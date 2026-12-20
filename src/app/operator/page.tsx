'use client';

import React, { useState, useEffect } from 'react';
import {
  Play,
  CheckCircle,
  Users,
  Database,
  Trophy,
  Search,
  Filter,
  Zap,
  UserCheck,
  Radio,
  Clock,
  Video,
} from 'lucide-react';
import { AdminLayout } from '@/components/shared/admin-layout';
import { MiniMediaPreview } from '@/components/shared/mini-media-preview';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Athlete, BracketDrawing, Judge, Match, TournamentSettings } from '@/types/database';
import { dbService } from '@/lib/db-service';
import { getRoleSession } from '@/lib/session';
import {
  groupPrestasiAthletes,
  groupPemulaByClass,
  groupSpeedKickAthletes,
  evaluatePemulaPoolStandings,
  evaluateSpeedKickPoolStandings,
  evaluatePrestasiClassProgress,
  getRequiredFormsCount,
  isPrestasiTwoVideoTarget,
  resolveJudgeVideoConfig,
  resolveAthletePoomsaeNames,
} from '@/lib/bracket-logic';
import { useFirebaseAuth } from '@/components/shared/firebase-provider';
import {
  formatScore,
  formatMinSecLabel,
  splitSecondsToMinSec,
  combineMinSecToSeconds,
  getYouTubeEmbedUrl,
  getActiveArenaCodes,
  type ArenaCode,
} from '@/lib/utils';

type BracketSubTab = 'prestasi' | 'pemula' | 'speed_kick' | 'atlet';

function Form2StartTimeEditor({
  initialSeconds,
  onSave,
}: {
  initialSeconds?: number | null;
  onSave: (seconds: number | null) => void;
}) {
  const { minutes, seconds } = splitSecondsToMinSec(initialSeconds);
  const hasSaved = typeof initialSeconds === 'number' && initialSeconds > 0;
  const [minText, setMinText] = useState<string>(hasSaved ? String(minutes) : '');
  const [secText, setSecText] = useState<string>(
    hasSaved ? String(seconds).padStart(2, '0') : ''
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(combineMinSecToSeconds(minText, secText));
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-center gap-1 bg-slate-100 px-2 py-1 rounded-xl border border-slate-200"
      title="Atur menit & detik mulai Gerakan 2 untuk atlet 1 video (kosongkan jika video berlanjut otomatis)"
    >
      <Clock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
      <span className="text-[10px] font-bold text-slate-600 whitespace-nowrap">Mulai G2:</span>
      <input
        type="number"
        min={0}
        max={120}
        inputMode="numeric"
        aria-label="Menit mulai Gerakan 2"
        placeholder="MM"
        value={minText}
        onChange={(e) => setMinText(e.target.value)}
        className="w-11 h-6 rounded-md border border-slate-300 bg-white px-1 text-center text-[11px] font-mono font-bold text-slate-900"
      />
      <span className="text-xs font-black text-slate-500">:</span>
      <input
        type="number"
        min={0}
        max={59}
        inputMode="numeric"
        aria-label="Detik mulai Gerakan 2"
        placeholder="DD"
        value={secText}
        onChange={(e) => setSecText(e.target.value)}
        className="w-11 h-6 rounded-md border border-slate-300 bg-white px-1 text-center text-[11px] font-mono font-bold text-slate-900"
      />
      <button
        type="submit"
        className="h-6 px-2 rounded-md bg-slate-900 hover:bg-[#C8102E] text-white text-[10px] font-black cursor-pointer transition-colors"
      >
        Set
      </button>
      {hasSaved && (
        <button
          type="button"
          onClick={() => {
            setMinText('');
            setSecText('');
            onSave(null);
          }}
          className="h-6 px-1.5 rounded-md bg-white border border-slate-300 hover:bg-red-50 text-slate-600 hover:text-red-700 text-[10px] font-black cursor-pointer"
          title="Hapus waktu mulai Gerakan 2"
          aria-label="Hapus waktu mulai Gerakan 2"
        >
          ×
        </button>
      )}
    </form>
  );
}

function YoutubeLinkEditor({
  athlete,
  onSave,
}: {
  athlete: Athlete;
  onSave: (url1: string, url2?: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [url1, setUrl1] = useState(athlete.youtube_url || '');
  const [url2, setUrl2] = useState(athlete.youtube_url_2 || '');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(url1.trim(), url2.trim() || undefined);
    setIsOpen(false);
  };

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setIsOpen(true)}
        className="h-8 text-xs font-bold border-gray-300 text-gray-700 hover:bg-gray-100 flex items-center gap-1 shrink-0"
        title="Ubah link YouTube atlet jika terjadi salah link"
      >
        <Video className="w-3.5 h-3.5 text-[#C8102E]" />
        <span>Ganti Link YouTube</span>
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 max-w-md w-full shadow-xl space-y-4">
            <h3 className="text-sm font-black text-gray-900">Ubah Link YouTube Atlet: {athlete.name}</h3>
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-gray-600 block mb-1">
                  Link YouTube Video 1 / Utama (Gerakan 1)
                </label>
                <input
                  type="text"
                  value={url1}
                  onChange={(e) => setUrl1(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full h-9 px-3 rounded-xl border border-gray-300 text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-600 block mb-1">
                  Link YouTube Video 2 (Gerakan 2 / Opsional)
                </label>
                <input
                  type="text"
                  value={url2}
                  onChange={(e) => setUrl2(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full h-9 px-3 rounded-xl border border-gray-300 text-xs font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsOpen(false)}
                  className="text-xs"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="bg-[#C8102E] hover:bg-[#9B0C23] text-white text-xs font-bold"
                >
                  Simpan Link YouTube
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

function cleanIdPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'item';
}

function createOperatorMatch(
  ath: Athlete,
  arena: ArenaCode,
  matchNumber: number,
  options: {
    round: 'penyisihan' | 'final' | 'grup';
    groupName?: string;
    notes?: string;
    indexOffset?: number;
    activeForm?: 1 | 2;
  }
): Match {
  const nowIso = new Date().toISOString();
  const formsCount: 1 | 2 = getRequiredFormsCount(ath);
  const initialActiveForm: 1 | 2 = formsCount === 2 && options.activeForm === 2 ? 2 : 1;
  const resolvedPoomsae = resolveAthletePoomsaeNames(ath, formsCount);
  const poomsae1 = resolvedPoomsae.poomsae_1;
  const poomsae2 = resolvedPoomsae.poomsae_2;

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
    active_form: initialActiveForm,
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
  const [judgesList, setJudgesList] = useState<Judge[]>([]);
  const [arenaRoster, setArenaRoster] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<TournamentSettings>(dbService.getSettings());
  const [bracketDrawings, setBracketDrawings] = useState<Record<string, BracketDrawing>>(
    dbService.getBracketDrawings()
  );
  const [alertMsg, setAlertMsg] = useState<string>('');

  // Prestasi bracket filters
  const [prestasiAgeFilter, setPrestasiAgeFilter] = useState<string>('ALL');
  const [prestasiGenderFilter, setPrestasiGenderFilter] = useState<'ALL' | 'Putra' | 'Putri' | 'Campuran'>('ALL');
  const [prestasiDrawFilter, setPrestasiDrawFilter] = useState<'ALL' | 'DRAWN' | 'UNDRAWN'>('ALL');
  const [prestasiStyleFilter, setPrestasiStyleFilter] = useState<'ALL' | 'Recognized' | 'Freestyle'>('ALL');
  const [prestasiParticipationFilter, setPrestasiParticipationFilter] = useState<'ALL' | 'individu' | 'pair'>('ALL');

  // Pemula status filter
  const [pemulaStatusFilter, setPemulaStatusFilter] = useState<'ALL' | 'UNSCORED' | 'SCORED'>('ALL');
  const [pemulaAgeFilter, setPemulaAgeFilter] = useState<string>('ALL');
  const [pemulaStyleFilter, setPemulaStyleFilter] = useState<'ALL' | 'Recognized' | 'Freestyle'>('ALL');
  const [pemulaParticipationFilter, setPemulaParticipationFilter] = useState<'ALL' | 'individu' | 'pair'>('ALL');

  // Direct athlete picker filters
  const [athleteSearch, setAthleteSearch] = useState('');
  const [athleteBranchFilter, setAthleteBranchFilter] = useState<'all' | 'poomsae' | 'speed_kick'>('all');
  const [sortByWinner, setSortByWinner] = useState<boolean>(true);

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
      setJudgesList(dbService.getJudges());
      setSettings(latestSettings);
      setBracketDrawings(dbService.getBracketDrawings());
      const validArenas = getActiveArenaCodes(latestSettings.arena_count);
      const effectiveArena = validArenas.includes(selectedArena) ? selectedArena : validArenas[0];
      if (effectiveArena !== selectedArena) {
        setSelectedArena(effectiveArena);
      }
      setArenaRoster(dbService.getArenaRoster(effectiveArena));
    };

    updateLocalState();
    const unsubscribe = dbService.subscribe(updateLocalState);
    return () => unsubscribe();
  }, [selectedArena]);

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
      activeForm?: 1 | 2;
    }
  ): Match => createOperatorMatch(ath, arena, matchNumber, options);

  // Send any athlete (from bracket or direct list) directly to Judge Console (stays on Operator page)
  const handleSendAthleteToJudges = (
    ath: Athlete,
    context?: {
      round?: 'penyisihan' | 'final' | 'grup';
      groupName?: string;
      activeForm?: 1 | 2;
    }
  ) => {
    const targetRound: 'penyisihan' | 'final' | 'grup' =
      context?.round || (ath.level === 'pemula' || ath.category_type === 'speed_kick' ? 'final' : 'penyisihan');
    const isTwo = isPrestasiTwoVideoTarget(ath);
    const targetForm: 1 | 2 = isTwo && context?.activeForm === 2 ? 2 : 1;
    const formTag = isTwo ? ` • Gerakan ${targetForm}` : '';

    const existingMatch = matches.find(
      (m) =>
        m.athlete_id === ath.id &&
        m.status !== 'selesai' &&
        m.status !== 'dibatalkan' &&
        (!context?.groupName || m.group_name === context.groupName.slice(0, 120))
    );

    if (existingMatch) {
      dbService.setActiveMatch(existingMatch.id, selectedArena, targetForm);
      setAlertMsg(
        `Atlet "${ath.name}" (Partai #${existingMatch.match_number}${formTag}) otomatis tampil & dinilai di Console Wasit Lapangan ${selectedArena}.`
      );
      return;
    }

    const nextNum = getNextMatchNumber(selectedArena) + 1;
    const newMatch = buildMatchForAthlete(ath, selectedArena, nextNum, {
      round: targetRound,
      groupName: context?.groupName,
      activeForm: targetForm,
      notes: context?.groupName
        ? `Dipilih Operator (${context.groupName})`
        : `Dipilih Langsung oleh Operator Lapangan ${selectedArena}`,
    });

    dbService.addMatches([newMatch]);
    dbService.setActiveMatch(newMatch.id, selectedArena, targetForm);
    setAlertMsg(
      `Atlet "${ath.name}" (Partai #${nextNum}${formTag}) otomatis tampil beserta videonya di Console Penilaian Wasit Lapangan ${selectedArena}.`
    );
  };

  const handleResetDisplayToStart = () => {
    if (!currentMatch) return;
    dbService.clearActiveMatch(selectedArena);
    setAlertMsg(
      `Console Wasit & Layar Media Lapangan ${selectedArena} dikembalikan ke tampilan awal (Menunggu Partai).`
    );
  };

  // Bracket groupings (Prestasi grouped by Gender & Kelompok Umur + Drawing Urutan Tampil)
  const prestasiClasses = groupPrestasiAthletes(athletes, bracketDrawings);
  const availablePrestasiAges = Array.from(new Set(prestasiClasses.map((c) => c.ageGroup)));
  const hasPairData = prestasiClasses.some((c) => c.participationType === 'pair');
  const hasFreestyleData = prestasiClasses.some((c) => c.poomsaeStyle === 'Freestyle');
  const filteredPrestasiClasses = prestasiClasses.filter((cls) => {
    if (prestasiGenderFilter !== 'ALL' && cls.gender !== prestasiGenderFilter) return false;
    if (prestasiAgeFilter !== 'ALL' && cls.ageGroup !== prestasiAgeFilter) return false;
    if (prestasiDrawFilter === 'DRAWN' && !cls.isDrawn) return false;
    if (prestasiDrawFilter === 'UNDRAWN' && cls.isDrawn) return false;
    if (prestasiStyleFilter !== 'ALL' && cls.poomsaeStyle !== prestasiStyleFilter) return false;
    if (prestasiParticipationFilter !== 'ALL' && cls.participationType !== prestasiParticipationFilter) return false;
    return true;
  });
  const prestasiClassesByGender = (['Putra', 'Putri', 'Campuran'] as const)
    .map((gender) => ({
      gender,
      classes: filteredPrestasiClasses.filter((c) => c.gender === gender),
    }))
    .filter((section) => section.classes.length > 0);

  const rawPemulaClasses = groupPemulaByClass(athletes, bracketDrawings);
  const availablePemulaAges = Array.from(new Set(rawPemulaClasses.map((c) => c.ageGroup)));
  const pemulaClasses = rawPemulaClasses.filter((cls) => {
    if (pemulaAgeFilter !== 'ALL' && cls.ageGroup !== pemulaAgeFilter) return false;
    if (pemulaStyleFilter !== 'ALL' && cls.poomsaeStyle !== pemulaStyleFilter) return false;
    if (pemulaParticipationFilter !== 'ALL' && cls.participationType !== pemulaParticipationFilter) return false;
    return true;
  });
  const pemulaPools = pemulaClasses.flatMap((c) => c.pools);
  const pemulaClassesByGender = (['Putra', 'Putri', 'Campuran'] as const)
    .map((gender) => ({
      gender,
      classes: pemulaClasses.filter((c) => c.gender === gender),
    }))
    .filter((section) => section.classes.length > 0);
  const speedKickClasses = groupSpeedKickAthletes(athletes, bracketDrawings);
  const speedKickPools = speedKickClasses.flatMap((c) => c.pools);
  const speedKickClassesByGender = (['Putra', 'Putri', 'Campuran'] as const)
    .map((gender) => ({
      gender,
      classes: speedKickClasses.filter((c) => c.gender === gender),
    }))
    .filter((section) => section.classes.length > 0);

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

  // Compact judge progress count for active match
  const isMatchTwoVideos = (m?: Match): boolean => {
    if (!m) return false;
    const liveAth = athletes.find((a) => a.id === m.athlete_id) || m.athlete;
    return isPrestasiTwoVideoTarget(m, liveAth);
  };

  const requiredJudgeCount = settings.judges_per_session || 3;
  const judgesPositions = Array.from({ length: requiredJudgeCount }, (_, i) => `J${i + 1}`);
  const isCurrentSpeedKick = currentMatch?.category_type === 'speed_kick';
  const currentLiveAthlete = currentMatch
    ? athletes.find((a) => a.id === currentMatch.athlete_id) || currentMatch.athlete
    : undefined;
  const isCurrentTwoVideos = isMatchTwoVideos(currentMatch) || isPrestasiTwoVideoTarget(currentMatch, currentLiveAthlete);
  const currentVideoConfig = resolveJudgeVideoConfig(
    currentMatch?.id,
    currentLiveAthlete,
    1,
    2,
    isCurrentSpeedKick ? 'speed_kick' : 'poomsae'
  );
  const isCurrentSingleVideoTwoForms =
    !isCurrentSpeedKick && currentVideoConfig.isSingleVideoTwoForms;
  const currentActiveForm: 1 | 2 = !isCurrentSpeedKick && currentMatch?.active_form === 2 ? 2 : 1;
  const f1SubmittedCurrent = currentMatch && !isCurrentSpeedKick
    ? judgesPositions.filter((pos) => Boolean(currentMatch.scores?.form1_scores?.[pos])).length
    : 0;
  const f2SubmittedCurrent = currentMatch && !isCurrentSpeedKick
    ? judgesPositions.filter((pos) => Boolean(currentMatch.scores?.form2_scores?.[pos])).length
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

        {/* Top Section: Left = Arena Selector & Controls | Top-Right = Mini Live Media Preview */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          <div className="xl:col-span-8 bg-white p-4 rounded-2xl border border-gray-200 shadow-xs flex flex-col justify-between gap-3">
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
            </div>

            {/* Compact Active Athlete Broadcast Bar (Sent to Judge Console) */}
            <div className="pt-3 border-t border-gray-100 flex flex-col gap-3">
              {currentMatch ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isCurrentSpeedKick && (
                      <>
                        <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl border border-gray-200">
                          <span className="text-[10px] font-bold text-gray-500 uppercase pl-1.5 hidden sm:inline">
                            {isCurrentSingleVideoTwoForms ? '1 Video:' : isCurrentTwoVideos ? '2 Video:' : 'Gerakan:'}
                          </span>
                          {([1, 2] as const).map((fNum) => {
                            const videoCount = fNum === 1 ? f1SubmittedCurrent : f2SubmittedCurrent;
                            const g2TimeLabel =
                              fNum === 2 ? formatMinSecLabel(currentLiveAthlete?.form2_start_seconds) : null;
                            return (
                              <button
                                key={fNum}
                                type="button"
                                onClick={() => {
                                  dbService.setActiveForm(currentMatch.id, fNum);
                                  const formName1 = (currentLiveAthlete?.poomsae_1 || '').trim() || currentMatch.poomsae_1;
                                  const formName2 = (currentLiveAthlete?.poomsae_2 || '').trim() || currentMatch.poomsae_2 || 'Gerakan 2';
                                  setAlertMsg(
                                    `Gerakan ${fNum} (${fNum === 1 ? formName1 : formName2})${g2TimeLabel ? ` mulai ${g2TimeLabel}` : ''} diaktifkan di Console Wasit & Media Lapangan ${selectedArena}.`
                                  );
                                }}
                                className={`px-3 py-1 rounded-lg text-[11px] font-black cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                                  currentActiveForm === fNum
                                    ? 'bg-[#C8102E] text-white shadow-xs'
                                    : 'text-gray-700 hover:bg-white'
                                }`}
                              >
                                <span>
                                  Gerakan {fNum}
                                  {g2TimeLabel ? ` • ${g2TimeLabel}` : ''}
                                </span>
                                <span
                                  className={`text-[10px] px-1 py-0.2 rounded ${
                                    currentActiveForm === fNum
                                      ? 'bg-white/20 text-white'
                                      : 'bg-gray-200 text-gray-700'
                                  }`}
                                >
                                  {videoCount}/{requiredJudgeCount}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {currentLiveAthlete && (
                          <Form2StartTimeEditor
                            key={`${currentLiveAthlete.id}-${currentLiveAthlete.form2_start_seconds ?? 'none'}`}
                            initialSeconds={currentLiveAthlete.form2_start_seconds}
                            onSave={(secs) => {
                              const updated: Athlete = {
                                ...currentLiveAthlete,
                                form2_start_seconds: secs,
                              };
                              void dbService.updateAthlete(updated);
                              const label = formatMinSecLabel(secs);
                              setAlertMsg(
                                label
                                  ? `Waktu mulai Gerakan 2 untuk "${currentLiveAthlete.name}" diset ke ${label}. Video otomatis mulai di ${label} saat Gerakan 2 aktif.`
                                  : `Waktu mulai Gerakan 2 untuk "${currentLiveAthlete.name}" dikosongkan (video berlanjut otomatis).`
                              );
                            }}
                          />
                        )}
                      </>
                    )}

                    {currentLiveAthlete && (
                      <YoutubeLinkEditor
                        key={`yt-${currentLiveAthlete.id}`}
                        athlete={currentLiveAthlete}
                        onSave={(u1, u2) => {
                          const updated: Athlete = {
                            ...currentLiveAthlete,
                            youtube_url: u1,
                            youtube_url_2: u2,
                          };
                          void dbService.updateAthlete(updated);
                          setAlertMsg(`Link YouTube untuk "${currentLiveAthlete.name}" berhasil diperbarui!`);
                        }}
                      />
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleResetDisplayToStart}
                      className="h-8 text-xs font-bold border-gray-300 text-gray-700 hover:bg-gray-100"
                      title="Kembalikan Console Wasit & Layar Media ke tampilan awal"
                    >
                      Reset Layar
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (!currentMatch) return;
                        if (!window.confirm(`Yakin ingin mereset hasil penilaian untuk atlet "${currentLiveAthlete?.name || '-'}" (Partai #${currentMatch.match_number})?`)) return;
                        const res = await dbService.clearMatchScore(currentMatch.id);
                        if (res.error) {
                          setAlertMsg(`Gagal mereset penilaian: ${res.error}`);
                        } else {
                          setAlertMsg(`Penilaian untuk partai #${currentMatch.match_number} berhasil direset dan siap dinilai ulang.`);
                        }
                      }}
                      className="h-8 text-xs font-bold border-amber-300 text-amber-800 hover:bg-amber-50"
                      title="Reset / hapus hasil penilaian partai aktif ini agar bisa dinilai ulang"
                    >
                      Reset Penilaian
                    </Button>
                  </div>

                  {currentVideoConfig.videoUrl && (
                    <div className="mt-2 rounded-xl overflow-hidden bg-black border border-gray-800 h-48 sm:h-56 relative">
                      <iframe
                        className="absolute inset-0 w-full h-full border-0"
                        src={getYouTubeEmbedUrl(currentVideoConfig.videoUrl, currentVideoConfig.startSeconds) || ''}
                        title="Preview Video Yang Sedang Dinilai"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  )}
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

          <div className="xl:col-span-4">
            <MiniMediaPreview
              selectedArena={selectedArena}
              currentMatch={currentMatch}
              activeAthlete={currentLiveAthlete}
              settings={settings}
              arenaRoster={arenaRoster}
              judgesList={judgesList}
              hasCloudJudgesData={dbService.hasCloudJudges()}
              compact={true}
            />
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

        {/* Prominent Sorting Banner Bar */}
        <div className="bg-gradient-to-r from-slate-900 to-[#C8102E] text-white p-4 rounded-2xl shadow-md flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <div className="font-black text-sm">Pengaturan Urutan Pemenang Bagan &amp; Pool</div>
              <div className="text-xs text-slate-300">
                {sortByWinner ? 'Aktif: Juara 1 (Emas) diposisikan di urutan teratas' : 'Urutan standar (Drawing/Abjad)'}
              </div>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => setSortByWinner((prev) => !prev)}
            className={`font-black text-xs gap-2 px-5 py-2.5 shadow-md cursor-pointer ${
              sortByWinner ? 'bg-amber-400 text-amber-950 hover:bg-amber-300' : 'bg-white text-gray-900 hover:bg-gray-100'
            }`}
          >
            <Trophy className="w-4 h-4 text-amber-600" />
            <span>{sortByWinner ? '✓ Urutan Pemenang (1, 2, 3) Aktif' : 'Aktifkan Urutan Pemenang (1, 2, 3)'}</span>
          </Button>
        </div>

        {/* Full-Width Operator Workspace: EKSEKUSI BAGAN & PILIH ATLET */}
        <div className="space-y-4">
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
                  <Zap className="w-3.5 h-3.5" /> Pool Speed Kicking ({speedKickPools.length})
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

              <Button
                type="button"
                size="sm"
                variant={sortByWinner ? 'default' : 'outline'}
                onClick={() => setSortByWinner((prev) => !prev)}
                className={`text-xs font-bold gap-1.5 cursor-pointer ${
                  sortByWinner ? 'bg-[#C8102E] hover:bg-[#9B0C23] text-white' : 'border-gray-300 text-gray-700'
                }`}
                title="Urutkan semua pool & bagan berdasarkan pemenang (Juara 1 Emas di atas)"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>{sortByWinner ? 'Urutan Pemenang (1, 2, 3 Aktif)' : 'Urutkan Pemenang (1, 2, 3)'}</span>
              </Button>
            </div>

            {/* SUB-TAB A: BAGAN PRESTASI POOMSAE */}
            {bracketSubTab === 'prestasi' && (
              <Card className="border-t-4 border-t-[#C8102E]">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-[#C8102E]" />
                    Bagan Prestasi Poomsae (Gender • Kelompok Umur) — Lapangan {selectedArena}
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Urutan tampil mengikuti hasil <strong>Drawing resmi dari Admin</strong>. Pilih <strong>Gerakan 1</strong> atau <strong>Gerakan 2</strong> pada atlet untuk mengirim ke Console Wasit Lapangan {selectedArena}.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Filters */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-gray-50 p-3 rounded-2xl border border-gray-200 text-xs">
                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Jenis Kelamin (Gender)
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
                        Kelompok Umur
                      </label>
                      <select
                        value={prestasiAgeFilter}
                        onChange={(e) => setPrestasiAgeFilter(e.target.value)}
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Semua Umur ({availablePrestasiAges.length})</option>
                        {availablePrestasiAges.map((age) => (
                          <option key={age} value={age}>
                            {age}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Gaya Poomsae
                      </label>
                      <select
                        value={prestasiStyleFilter}
                        onChange={(e) =>
                          setPrestasiStyleFilter(e.target.value as 'ALL' | 'Recognized' | 'Freestyle')
                        }
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Semua Gaya</option>
                        <option value="Recognized">Recognized</option>
                        <option value="Freestyle">Freestyle</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Partisipasi
                      </label>
                      <select
                        value={prestasiParticipationFilter}
                        onChange={(e) =>
                          setPrestasiParticipationFilter(e.target.value as 'ALL' | 'individu' | 'pair')
                        }
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Individu & Pair</option>
                        <option value="individu">Individu Saja</option>
                        <option value="pair">Pair Saja</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Status Drawing
                      </label>
                      <select
                        value={prestasiDrawFilter}
                        onChange={(e) =>
                          setPrestasiDrawFilter(e.target.value as 'ALL' | 'DRAWN' | 'UNDRAWN')
                        }
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Semua Status</option>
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
                          setPrestasiStyleFilter('ALL');
                          setPrestasiParticipationFilter('ALL');
                        }}
                        className="w-full h-9 text-xs font-bold bg-white"
                      >
                        <Filter className="w-3.5 h-3.5 mr-1.5" /> Reset
                      </Button>
                    </div>
                  </div>

                  {filteredPrestasiClasses.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                      Tidak ada kelas Bagan Prestasi Poomsae yang sesuai dengan filter.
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
                          <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b-2 ${sectionTheme.header}`}>
                            <div className="flex items-center gap-2">
                              <Badge className={`text-[11px] font-black uppercase px-2.5 py-0.5 ${sectionTheme.badge}`}>
                                Cluster {section.gender}
                              </Badge>
                              <span className={`text-xs font-extrabold ${sectionTheme.metaText}`}>
                                {section.classes.length} Kelompok Umur • {sectionTotalAthletes} Atlet
                              </span>
                            </div>
                          </div>

                          <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                            {section.classes.map((cls) => {
                              const classLabel = cls.className.slice(0, 120);
                              const classAthleteIds = new Set(cls.athletes.map((a) => a.id));
                              const scheduledInArena = matches.filter(
                                (m) =>
                                  m.level === 'prestasi' &&
                                  m.round === cls.initialRound &&
                                  m.group_name === classLabel &&
                                  classAthleteIds.has(m.athlete_id)
                              ).length;
                              const classProgress = evaluatePrestasiClassProgress(cls, allMatches, settings);

                              return (
                                <div
                                  key={cls.key}
                                  className={`rounded-xl border-2 border-t-4 bg-white overflow-hidden flex flex-col transition-all ${
                                    classProgress.isClassCompleted
                                      ? 'border-emerald-500 border-t-emerald-600 ring-2 ring-emerald-200/90 shadow-md'
                                      : `border-slate-300 ${sectionTheme.cardTop} shadow-sm`
                                  }`}
                                >
                                  <div
                                    className={`p-3 border-b-2 space-y-1.5 ${
                                      classProgress.isClassCompleted
                                        ? 'bg-emerald-100/90 border-emerald-300'
                                        : 'bg-slate-100/90 border-slate-200'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                                      <div className="flex flex-wrap items-center gap-1">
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
                                        {!cls.isDrawn && (
                                          <Badge
                                            variant="outline"
                                            className="text-[10px] font-black border-amber-400 bg-amber-50 text-amber-800"
                                          >
                                            Belum Drawing
                                          </Badge>
                                        )}
                                        {classProgress.isClassCompleted && (
                                          <Badge className="bg-emerald-600 text-white text-[10px] font-black uppercase shadow-xs">
                                            ✓ Selesai Dinilai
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
                                          ? `Final (${cls.athletes.length})`
                                          : `Penyisihan (${cls.athletes.length})`}
                                      </Badge>
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] text-gray-600">
                                      <span className="font-extrabold text-gray-900 truncate">{cls.className}</span>
                                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                        {classProgress.completedCount > 0 && (
                                          <span className="font-black text-emerald-800 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded-md">
                                            Dinilai: {classProgress.completedCount}/{classProgress.totalCount}
                                          </span>
                                        )}
                                        <span className="font-bold text-slate-700 bg-white border border-slate-300 px-2 py-0.5 rounded-md">
                                          Lap {selectedArena}: {scheduledInArena}/{cls.athletes.length}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="p-2.5 bg-white flex-1">
                                    <div
                                      className={`rounded-lg border overflow-hidden ${
                                        classProgress.isClassCompleted
                                          ? 'border-emerald-300'
                                          : 'border-slate-300'
                                      }`}
                                    >
                                      <div className="max-h-60 overflow-y-auto divide-y divide-slate-200">
                                        {cls.athletes.map((ath, idx) => {
                                          const activeHere = currentMatch?.athlete_id === ath.id;
                                          const activeFormHere: 1 | 2 =
                                            activeHere && currentMatch?.active_form === 2 ? 2 : 1;
                                          const athProgress = classProgress.byAthleteId[ath.id];
                                          const athMatch = matches.find(
                                            (m) =>
                                              m.athlete_id === ath.id &&
                                              m.status !== 'dibatalkan' &&
                                              (!classLabel || m.group_name === classLabel.slice(0, 120))
                                          );
                                          const v1Count = athMatch
                                            ? judgesPositions.filter((pos) =>
                                                Boolean(athMatch.scores?.form1_scores?.[pos])
                                              ).length
                                            : 0;
                                          const v2Count = athMatch
                                            ? judgesPositions.filter((pos) =>
                                                Boolean(athMatch.scores?.form2_scores?.[pos])
                                              ).length
                                            : 0;
                                          return (
                                            <div
                                              key={ath.id}
                                              className={`flex flex-col gap-1.5 px-2.5 py-2 text-xs transition-colors ${
                                                activeHere
                                                  ? 'bg-blue-50 border-l-4 border-l-blue-600'
                                                  : athProgress?.isScored
                                                    ? 'bg-emerald-50/95 border-l-4 border-l-emerald-500'
                                                    : athProgress?.isInProgress
                                                      ? 'bg-amber-50/90 border-l-4 border-l-amber-400'
                                                      : idx % 2 === 0
                                                        ? 'bg-white'
                                                        : 'bg-gray-100/90'
                                              }`}
                                            >
                                              <div className="flex items-center gap-2 min-w-0">
                                                {athProgress?.isScored ? (
                                                  <span className="px-1.5 h-5 rounded-md bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                                    {cls.isDrawn ? `✓ #${idx + 1}` : `✓ ${idx + 1}`}
                                                  </span>
                                                ) : cls.isDrawn ? (
                                                  <span className="px-1.5 h-5 rounded-md bg-[#C8102E] text-white text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                                    #{idx + 1}
                                                  </span>
                                                ) : (
                                                  <span className="w-5 h-5 rounded-md bg-white border border-slate-300 text-[10px] font-black text-slate-700 flex items-center justify-center shrink-0 tabular-nums">
                                                    {idx + 1}
                                                  </span>
                                                )}
                                                <div className="min-w-0 flex-1">
                                                  <div className="font-bold text-gray-900 truncate">
                                                    {ath.name}
                                                    {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                                  </div>
                                                  <div className="text-[10px] text-gray-600 flex flex-wrap items-center gap-1">
                                                    <span className="truncate">
                                                      {ath.contingent || '-'} • {ath.dan_level || '-'}
                                                    </span>
                                                    {athProgress?.isScored && (
                                                      <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white font-black text-[9px] tabular-nums">
                                                        ✓ Selesai{athProgress.score !== null ? ` • ${formatScore(athProgress.score)}` : ''}
                                                      </span>
                                                    )}
                                                  </div>
                                                </div>
                                              </div>
                                              <div className="flex items-center gap-1.5 pl-7">
                                                {(() => {
                                                  const singleVideoMode = resolveJudgeVideoConfig(
                                                    athMatch?.id,
                                                    ath,
                                                    1,
                                                    2,
                                                    'poomsae'
                                                  ).isSingleVideoTwoForms;
                                                  return ([1, 2] as const).map((vNum) => {
                                                    const isThisActive = activeHere && activeFormHere === vNum;
                                                    const vCount = vNum === 1 ? v1Count : v2Count;
                                                    const isVScored = vCount >= requiredJudgeCount;
                                                    const g2Time =
                                                      vNum === 2 ? formatMinSecLabel(ath.form2_start_seconds) : null;
                                                    return (
                                                      <Button
                                                        key={vNum}
                                                        type="button"
                                                        size="sm"
                                                        onClick={() =>
                                                          handleSendAthleteToJudges(ath, {
                                                            round: cls.initialRound,
                                                            groupName: classLabel,
                                                            activeForm: vNum,
                                                          })
                                                        }
                                                        title={
                                                          singleVideoMode
                                                            ? `Aktifkan penilaian Gerakan ${vNum} (1 Video${g2Time ? `, mulai ${g2Time}` : ''}) di Console Wasit & Media`
                                                            : `Tampilkan Gerakan ${vNum} (Video ${vNum}) ke Console Wasit & Media`
                                                        }
                                                        className={`flex-1 h-7 px-2 text-[10px] font-black ${
                                                          isThisActive
                                                            ? 'bg-[#C8102E] hover:bg-[#9B0C23] text-white ring-2 ring-red-200'
                                                            : isVScored
                                                              ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                                              : 'bg-gray-900 hover:bg-[#C8102E] text-white'
                                                        }`}
                                                      >
                                                        <Play className="w-2.5 h-2.5 mr-1" />
                                                        Gerakan {vNum}
                                                        {g2Time ? ` (${g2Time})` : ''}
                                                        {vCount > 0 ? ` (${vCount}/${requiredJudgeCount})` : ''}
                                                      </Button>
                                                    );
                                                  });
                                                })()}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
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
            )}

            {/* SUB-TAB B: POOL PEMULA / FESTIVAL */}
            {bracketSubTab === 'pemula' && (() => {
              const pemulaSummary = pemulaClasses.reduce(
                (acc, cls) => {
                  const classPoolStandings = cls.pools.map((pool) =>
                    evaluatePemulaPoolStandings(pool, allMatches, settings)
                  );
                  acc.total += cls.athletes.length;
                  acc.scored += classPoolStandings.reduce((s, p) => s + p.completedCount, 0);
                  return acc;
                },
                { total: 0, scored: 0 }
              );
              const pemulaUnscoredCount = Math.max(0, pemulaSummary.total - pemulaSummary.scored);

              return (
              <Card className="border-t-4 border-t-emerald-600">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Users className="w-5 h-5 text-emerald-600" />
                        Pool Pemula / Festival — Lapangan {selectedArena}
                      </CardTitle>
                      <CardDescription className="text-xs mt-0.5">
                        Susunan pool dikelompokkan berdasarkan Gender &amp; Kelompok Umur mengikuti hasil drawing / ploting Admin. Partai yang <strong>Sudah Dinilai</strong> ditandai hijau (✓), sedangkan yang <strong>Belum Dinilai</strong> siap ditampilkan ke Console Wasit Lapangan {selectedArena}.
                      </CardDescription>
                    </div>

                    {pemulaSummary.total > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[11px] font-black bg-emerald-50 text-emerald-800 border-emerald-300 px-2.5 py-1">
                          ✓ Sudah Dinilai: {pemulaSummary.scored}/{pemulaSummary.total}
                        </Badge>
                        <Badge variant="outline" className="text-[11px] font-black bg-slate-100 text-slate-700 border-slate-300 px-2.5 py-1">
                          Belum Dinilai: {pemulaUnscoredCount}
                        </Badge>
                      </div>
                    )}
                  </div>

                  {/* Pemula Filters */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 bg-emerald-50/50 p-3 rounded-2xl border border-emerald-200 text-xs mt-3">
                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Kelompok Umur
                      </label>
                      <select
                        value={pemulaAgeFilter}
                        onChange={(e) => setPemulaAgeFilter(e.target.value)}
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Semua Umur ({availablePemulaAges.length})</option>
                        {availablePemulaAges.map((age) => (
                          <option key={age} value={age}>
                            {age}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Gaya Poomsae
                      </label>
                      <select
                        value={pemulaStyleFilter}
                        onChange={(e) =>
                          setPemulaStyleFilter(e.target.value as 'ALL' | 'Recognized' | 'Freestyle')
                        }
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Semua Gaya</option>
                        <option value="Recognized">Recognized</option>
                        <option value="Freestyle">Freestyle</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Partisipasi
                      </label>
                      <select
                        value={pemulaParticipationFilter}
                        onChange={(e) =>
                          setPemulaParticipationFilter(e.target.value as 'ALL' | 'individu' | 'pair')
                        }
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Individu & Pair</option>
                        <option value="individu">Individu Saja</option>
                        <option value="pair">Pair Saja</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Status Nilai
                      </label>
                      <select
                        value={pemulaStatusFilter}
                        onChange={(e) =>
                          setPemulaStatusFilter(e.target.value as 'ALL' | 'UNSCORED' | 'SCORED')
                        }
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Semua Status</option>
                        <option value="UNSCORED">Belum Dinilai</option>
                        <option value="SCORED">Sudah Dinilai</option>
                      </select>
                    </div>

                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPemulaAgeFilter('ALL');
                          setPemulaStyleFilter('ALL');
                          setPemulaParticipationFilter('ALL');
                          setPemulaStatusFilter('ALL');
                        }}
                        className="w-full h-9 text-xs font-bold bg-white"
                      >
                        <Filter className="w-3.5 h-3.5 mr-1.5" /> Reset
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {pemulaClasses.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                      Belum ada atlet Poomsae kategori Pemula / Festival yang terdaftar.
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {pemulaClassesByGender.map((section) => {
                        const visibleClasses = section.classes
                          .map((cls) => {
                            const poolStandings = cls.pools.map((pool) =>
                              evaluatePemulaPoolStandings(pool, allMatches, settings)
                            );
                            const visiblePools = cls.pools
                              .map((pool, poolIdx) => {
                                const poolStanding = poolStandings[poolIdx];
                                const filteredAthletes = pool.athletes.filter((ath) => {
                                  const st = poolStanding.byAthleteId[ath.id];
                                  if (pemulaStatusFilter === 'SCORED') return Boolean(st?.isScored);
                                  if (pemulaStatusFilter === 'UNSCORED') return !st?.isScored;
                                  return true;
                                });
                                return { pool, poolStanding, filteredAthletes };
                              })
                              .filter((entry) => entry.filteredAthletes.length > 0);
                            return { cls, poolStandings, visiblePools };
                          })
                          .filter((entry) => entry.visiblePools.length > 0);

                        if (visibleClasses.length === 0) return null;

                        const sectionAthletes = section.classes.reduce((sum, c) => sum + c.athletes.length, 0);
                        const sectionPools = section.classes.reduce((sum, c) => sum + c.pools.length, 0);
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
                            <div className={`px-4 py-2.5 border-b-2 ${genderHeaderBg} flex flex-wrap items-center justify-between gap-2`}>
                              <div className="flex items-center gap-2">
                                <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-black uppercase ${genderAccent}`}>
                                  Cluster {section.gender}
                                </span>
                                <span className="text-xs font-extrabold">
                                  {section.classes.length} Kelompok Umur • {sectionPools} Pool • {sectionAthletes} Atlet
                                </span>
                              </div>
                            </div>

                            <div className="p-3.5 space-y-4">
                              {visibleClasses.map(({ cls, poolStandings, visiblePools }) => {
                                const classScoredCount = poolStandings.reduce(
                                  (sum, s) => sum + s.completedCount,
                                  0
                                );
                                const isPemulaClassCompleted =
                                  cls.pools.length > 0 && poolStandings.every((s) => s.isPoolCompleted);

                                return (
                                <div
                                  key={cls.key}
                                  className={`rounded-xl border-2 border-t-4 border-t-emerald-600 bg-white overflow-hidden transition-all ${
                                    isPemulaClassCompleted
                                      ? 'border-emerald-500 ring-2 ring-emerald-200/90 shadow-md'
                                      : 'border-slate-300'
                                  }`}
                                >
                                  <div
                                    className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                                      isPemulaClassCompleted
                                        ? 'bg-emerald-100/90 border-emerald-300'
                                        : 'bg-slate-100/90 border-slate-200'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-black text-xs text-slate-900">
                                        {cls.ageGroup}
                                      </span>
                                      <Badge variant="outline" className="text-[10px] font-black bg-white border-slate-300">
                                        {cls.pools.length} Pool • {cls.athletes.length} Atlet
                                      </Badge>
                                      {cls.isManualPlot ? (
                                        <Badge variant="outline" className="text-[10px] font-black bg-indigo-50 text-indigo-800 border-indigo-300">
                                          ✓ Ploting Manual Admin
                                        </Badge>
                                      ) : cls.isDrawn ? (
                                        <Badge variant="outline" className="text-[10px] font-black bg-emerald-50 text-emerald-800 border-emerald-300">
                                          ✓ Urutan Drawing Admin
                                        </Badge>
                                      ) : (
                                        <Badge variant="outline" className="text-[10px] font-black bg-amber-50 text-amber-800 border-amber-300">
                                          Urutan Abjad (Belum Drawing)
                                        </Badge>
                                      )}
                                      {isPemulaClassCompleted ? (
                                        <Badge className="bg-emerald-600 text-white text-[10px] font-black uppercase shadow-xs">
                                          ✓ Selesai Dinilai ({classScoredCount}/{cls.athletes.length})
                                        </Badge>
                                      ) : (
                                        <Badge
                                          variant="outline"
                                          className={`text-[10px] font-black ${
                                            classScoredCount > 0
                                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                              : 'bg-white text-slate-600 border-slate-300'
                                          }`}
                                        >
                                          Sudah Dinilai: {classScoredCount}/{cls.athletes.length}
                                        </Badge>
                                      )}
                                    </div>
                                  </div>

                                  <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 bg-slate-50/50">
                                    {visiblePools.map(({ pool, poolStanding, filteredAthletes }) => {
                                      return (
                                        <div
                                          key={pool.groupName}
                                          className={`rounded-xl border-2 bg-white overflow-hidden flex flex-col transition-all ${
                                            poolStanding.isPoolCompleted
                                              ? 'border-emerald-500 ring-2 ring-emerald-200/90 shadow-md'
                                              : 'border-emerald-400 shadow-xs'
                                          }`}
                                        >
                                          <div
                                            className={`px-3 py-2 border-b-2 flex items-center justify-between gap-2 ${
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
                                                {pool.poolCode} • {cls.ageGroup} ({cls.gender})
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
                                                    Dinilai {poolStanding.completedCount}/{poolStanding.totalCount}
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                            <Badge
                                              variant="outline"
                                              className={`text-[10px] font-black shrink-0 ${
                                                poolStanding.isPoolCompleted
                                                  ? 'bg-white text-emerald-800 border-0 shadow-xs'
                                                  : 'bg-white text-emerald-800 border-emerald-300'
                                              }`}
                                            >
                                              {poolStanding.isPoolCompleted ? '✓ Hasil Juara' : `${pool.athletes.length} Atlet`}
                                            </Badge>
                                          </div>
                                          <div className="divide-y divide-gray-200 flex-1">
                              {[...filteredAthletes].sort((a, b) => {
                                if (!sortByWinner) {
                                  return pool.athletes.findIndex((p) => p.id === a.id) - pool.athletes.findIndex((p) => p.id === b.id);
                                }
                                const sa = poolStanding.byAthleteId[a.id];
                                const sb = poolStanding.byAthleteId[b.id];
                                const rankA = sa?.rank ?? 999;
                                const rankB = sb?.rank ?? 999;
                                if (rankA !== rankB) return rankA - rankB;
                                const scoreA = sa?.score ?? -1;
                                const scoreB = sb?.score ?? -1;
                                if (scoreA !== scoreB) return scoreB - scoreA;
                                return a.name.localeCompare(b.name, 'id');
                              }).map((ath) => {
                                              const originalIdx = pool.athletes.findIndex((p) => p.id === ath.id);
                                              const standing = poolStanding.byAthleteId[ath.id];
                                              const activeHere = currentMatch?.athlete_id === ath.id;
                                              const subCount = standing?.submittedJudgeCount ?? 0;
                                              const reqCount = standing?.requiredJudgeCount ?? requiredJudgeCount;
                                              return (
                                                <div
                                                  key={ath.id}
                                                  className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                                                    activeHere
                                                      ? 'bg-blue-50 border-l-4 border-l-blue-600'
                                                      : standing?.isScored
                                                        ? 'bg-emerald-50/95 border-l-4 border-l-emerald-600'
                                                        : standing?.isInProgress
                                                          ? 'bg-amber-50/90 border-l-4 border-l-amber-500'
                                                          : `border-l-4 border-l-transparent ${originalIdx % 2 === 0 ? 'bg-white' : 'bg-gray-100/90'}`
                                                  }`}
                                                >
                                                  <div className="flex items-center gap-2 min-w-0">
                                                    <span
                                                      className={`w-5 h-5 rounded border text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                                                        activeHere
                                                          ? 'bg-blue-600 text-white border-blue-700'
                                                          : standing?.isScored
                                                            ? 'bg-emerald-600 text-white border-emerald-700'
                                                            : standing?.isInProgress
                                                              ? 'bg-amber-500 text-white border-amber-600'
                                                              : 'bg-white text-gray-700 border-gray-300'
                                                      }`}
                                                    >
                                                      {standing?.isScored ? '✓' : originalIdx + 1}
                                                    </span>
                                                    <div className="min-w-0">
                                                      <div className="font-bold text-gray-900 truncate">
                                                        {ath.name}
                                                        {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                                      </div>
                                                      <div className="text-[10px] text-gray-600 flex flex-wrap items-center gap-1 mt-0.5">
                                                        <span className="truncate">{ath.contingent}</span>
                                                        {activeHere ? (
                                                          <span className="px-1.5 py-0.2 rounded bg-blue-600 text-white font-black text-[9px] tabular-nums">
                                                            ● Tampil ({subCount}/{reqCount} Wasit){standing?.isScored && standing.score !== null ? ` • ${formatScore(standing.score)}` : ''}
                                                          </span>
                                                        ) : poolStanding.isPoolCompleted && standing?.medalInfo && standing.juaraLabel ? (
                                                          <>
                                                            <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white font-black text-[9px] tabular-nums">
                                                              ✓ Sudah Dinilai{standing.score !== null ? ` • ${formatScore(standing.score)}` : ''}
                                                            </span>
                                                            <span className={`px-1.5 py-0.2 rounded border font-black text-[9px] ${standing.medalInfo.color}`}>
                                                              {standing.juaraLabel} • {standing.medalInfo.medal}
                                                            </span>
                                                          </>
                                                        ) : standing?.isScored && standing.score !== null ? (
                                                          <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white font-black text-[9px] tabular-nums">
                                                            ✓ Sudah Dinilai • {formatScore(standing.score)} ({subCount}/{reqCount})
                                                          </span>
                                                        ) : standing?.isInProgress ? (
                                                          <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 font-black text-[9px] tabular-nums">
                                                            ⏳ Proses Nilai ({subCount}/{reqCount} Wasit)
                                                          </span>
                                                        ) : (
                                                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-300 font-bold text-[9px]">
                                                            Belum Dinilai
                                                          </span>
                                                        )}
                                                      </div>
                                                    </div>
                                                  </div>
                                                  <Button
                                                    type="button"
                                                    size="sm"
                                                    variant={standing?.isScored && !activeHere ? 'outline' : 'default'}
                                                    onClick={() =>
                                                      handleSendAthleteToJudges(ath, {
                                                        round: 'final',
                                                        groupName: pool.groupName,
                                                      })
                                                    }
                                                    className={`h-7 px-2.5 text-[10px] font-black shrink-0 ${
                                                      activeHere
                                                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                                        : standing?.isScored
                                                          ? 'border-emerald-400 bg-white text-emerald-800 hover:bg-emerald-100'
                                                          : standing?.isInProgress
                                                            ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                                            : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                                    }`}
                                                  >
                                                    {activeHere ? (
                                                      'Aktif'
                                                    ) : standing?.isScored ? (
                                                      <>
                                                        <CheckCircle className="w-3 h-3 mr-1" /> Nilai Ulang
                                                      </>
                                                    ) : standing?.isInProgress ? (
                                                      <>
                                                        <Play className="w-3 h-3 mr-1" /> Lanjutkan
                                                      </>
                                                    ) : (
                                                      <>
                                                        <Play className="w-3 h-3 mr-1" /> Tampilkan
                                                      </>
                                                    )}
                                                  </Button>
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
                      {pemulaStatusFilter !== 'ALL' &&
                        pemulaClassesByGender.every((section) =>
                          section.classes.every((cls) =>
                            cls.pools.every((pool) => {
                              const st = evaluatePemulaPoolStandings(pool, allMatches, settings);
                              return pemulaStatusFilter === 'SCORED'
                                ? st.completedCount === 0
                                : st.completedCount >= st.totalCount;
                            })
                          )
                        ) && (
                          <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                            {pemulaStatusFilter === 'SCORED'
                              ? 'Belum ada partai Pemula yang selesai dinilai.'
                              : 'Semua partai Pemula sudah selesai dinilai!'}
                          </div>
                        )}
                    </div>
                  )}
                </CardContent>
              </Card>
              );
            })()}

            {/* SUB-TAB C: POOL SPEED KICKING */}
            {bracketSubTab === 'speed_kick' && (
              <Card className="border-t-4 border-t-amber-500">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Zap className="w-5 h-5 text-amber-600" />
                    Pool Speed Kicking — Lapangan {selectedArena}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Susunan pool dikelompokkan berdasarkan Gender &amp; Kelompok Umur mengikuti hasil drawing resmi Admin. Pilih atlet untuk langsung tampil di Console Penilaian Wasit Lapangan {selectedArena}.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {speedKickClasses.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                      Belum ada atlet Speed Kicking yang terdaftar.
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {speedKickClassesByGender.map((section) => {
                        const sectionAthletes = section.classes.reduce((sum, c) => sum + c.athletes.length, 0);
                        const sectionPools = section.classes.reduce((sum, c) => sum + c.pools.length, 0);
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
                            <div className={`px-4 py-2.5 border-b-2 ${genderHeaderBg} flex flex-wrap items-center justify-between gap-2`}>
                              <div className="flex items-center gap-2">
                                <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-black uppercase ${genderAccent}`}>
                                  Cluster {section.gender}
                                </span>
                                <span className="text-xs font-extrabold">
                                  {section.classes.length} Kelompok Umur • {sectionPools} Pool • {sectionAthletes} Atlet
                                </span>
                              </div>
                            </div>

                            <div className="p-3.5 space-y-4">
                              {section.classes.map((cls) => {
                                const poolStandings = cls.pools.map((pool) =>
                                  evaluateSpeedKickPoolStandings(pool, allMatches, settings)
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
                                    className={`rounded-xl border-2 border-t-4 bg-white overflow-hidden transition-all ${
                                      isSpeedKickClassCompleted
                                        ? 'border-emerald-500 border-t-emerald-600 ring-2 ring-emerald-200/90 shadow-md'
                                        : 'border-slate-300 border-t-amber-500'
                                    }`}
                                  >
                                    <div
                                      className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                                        isSpeedKickClassCompleted
                                          ? 'bg-emerald-100/90 border-emerald-300'
                                          : 'bg-slate-100/90 border-slate-200'
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-black text-xs text-slate-900">
                                          {cls.ageGroup}
                                        </span>
                                        <Badge variant="outline" className="text-[10px] font-black bg-white border-slate-300">
                                          {cls.pools.length} Pool • {cls.athletes.length} Atlet
                                        </Badge>
                                        {cls.isDrawn ? (
                                          <Badge variant="outline" className="text-[10px] font-black bg-emerald-50 text-emerald-800 border-emerald-300">
                                            ✓ Urutan Drawing Admin
                                          </Badge>
                                        ) : (
                                          <Badge variant="outline" className="text-[10px] font-black bg-amber-50 text-amber-800 border-amber-300">
                                            Urutan Abjad (Belum Drawing)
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
                                      </div>
                                    </div>

                                    <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 bg-slate-50/50">
                                      {cls.pools.map((pool, poolIdx) => {
                                        const poolStanding = poolStandings[poolIdx];
                                        return (
                                          <div
                                            key={pool.groupName}
                                            className={`rounded-xl border-2 bg-white overflow-hidden flex flex-col transition-all ${
                                              poolStanding.isPoolCompleted
                                                ? 'border-emerald-500 ring-2 ring-emerald-200/90 shadow-md'
                                                : 'border-amber-400 shadow-xs'
                                            }`}
                                          >
                                            <div
                                              className={`px-3 py-2 border-b-2 flex items-center justify-between gap-2 ${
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
                                                  {pool.poolCode} • {cls.ageGroup} ({cls.gender})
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
                                                      Dinilai {poolStanding.completedCount}/{poolStanding.totalCount}
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                              <Badge
                                                variant="outline"
                                                className={`text-[10px] font-black shrink-0 ${
                                                  poolStanding.isPoolCompleted
                                                    ? 'bg-white text-emerald-800 border-0 shadow-xs'
                                                    : 'bg-white text-amber-900 border-amber-300'
                                                }`}
                                              >
                                                {poolStanding.isPoolCompleted ? '✓ Hasil Juara' : `${pool.athletes.length} Atlet`}
                                              </Badge>
                                            </div>
                                            <div className="divide-y divide-gray-200 flex-1">
                                              {pool.athletes.map((ath, idx) => {
                                                const standing = poolStanding.byAthleteId[ath.id];
                                                const activeHere = currentMatch?.athlete_id === ath.id;
                                                return (
                                                  <div
                                                    key={ath.id}
                                                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                                                      activeHere
                                                        ? 'bg-blue-50 border-l-4 border-l-blue-600'
                                                        : standing?.isScored
                                                          ? 'bg-emerald-50/95 border-l-4 border-l-emerald-500'
                                                          : standing?.isInProgress
                                                            ? 'bg-amber-50/90 border-l-4 border-l-amber-400'
                                                            : idx % 2 === 0
                                                              ? 'bg-white'
                                                              : 'bg-gray-100/90'
                                                    }`}
                                                  >
                                                    <div className="flex items-center gap-2 min-w-0">
                                                      <span
                                                        className={`w-5 h-5 rounded border text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                                                          standing?.isScored
                                                            ? 'bg-emerald-600 text-white border-emerald-700'
                                                            : 'bg-white text-gray-700 border-gray-300'
                                                        }`}
                                                      >
                                                        {standing?.isScored ? '✓' : idx + 1}
                                                      </span>
                                                      <div className="min-w-0">
                                                        <div className="font-bold text-gray-900 truncate">
                                                          {ath.name}
                                                        </div>
                                                        <div className="text-[10px] text-gray-600 flex flex-wrap items-center gap-1">
                                                          <span className="truncate">{ath.contingent}</span>
                                                          {poolStanding.isPoolCompleted && standing?.medalInfo && standing.juaraLabel ? (
                                                            <>
                                                              <span>•</span>
                                                              {standing.score !== null && (
                                                                <span className="font-black text-emerald-900 tabular-nums">
                                                                  {standing.score.toFixed(1)} pts
                                                                </span>
                                                              )}
                                                              <span className={`px-1.5 py-0.2 rounded border font-black text-[9px] ${standing.medalInfo.color}`}>
                                                                {standing.juaraLabel} • {standing.medalInfo.medal}
                                                              </span>
                                                            </>
                                                          ) : standing?.isScored && standing.score !== null ? (
                                                            <>
                                                              <span>•</span>
                                                              <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white font-black text-[9px] tabular-nums">
                                                                ✓ Selesai • {standing.score.toFixed(1)} pts
                                                              </span>
                                                            </>
                                                          ) : standing?.isInProgress ? (
                                                            <>
                                                              <span>•</span>
                                                              <span className="font-bold text-amber-700">Sedang Dinilai</span>
                                                            </>
                                                          ) : null}
                                                        </div>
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
                                                      className={`h-7 px-2.5 text-[10px] font-black shrink-0 ${
                                                        activeHere
                                                          ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                                          : standing?.isScored
                                                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                                            : 'bg-amber-600 hover:bg-amber-700 text-white'
                                                      }`}
                                                    >
                                                      <Play className="w-3 h-3 mr-1" /> {activeHere ? 'Aktif' : standing?.isScored ? 'Nilai Ulang' : 'Tampilkan'}
                                                    </Button>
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
                            const isTwoVideos = isPrestasiTwoVideoTarget(ath);
                            const activeHere = currentMatch?.athlete_id === ath.id;
                            const activeFormHere: 1 | 2 =
                              activeHere && currentMatch?.active_form === 2 ? 2 : 1;
                            const athMatches = allMatches.filter(
                              (m) => m.athlete_id === ath.id && m.status !== 'dibatalkan'
                            );
                            const scoredMatch = athMatches.find((m) => {
                              const f1Cnt = judgesPositions.filter((p) => Boolean(m.scores?.form1_scores?.[p])).length;
                              const f2Cnt = judgesPositions.filter((p) => Boolean(m.scores?.form2_scores?.[p])).length;
                              const skCnt = judgesPositions.filter((p) => Boolean(m.scores?.speed_kick_scores?.[p])).length;
                              const hasAll = isSK
                                ? skCnt >= requiredJudgeCount
                                : isTwoVideos
                                  ? f1Cnt >= requiredJudgeCount && f2Cnt >= requiredJudgeCount
                                  : f1Cnt >= requiredJudgeCount;
                              return (
                                (m.status === 'selesai' || hasAll) &&
                                ((typeof m.final_score === 'number' && m.final_score > 0) ||
                                  (typeof m.speed_kick_total_points === 'number' && m.speed_kick_total_points > 0))
                              );
                            });
                            return (
                              <tr
                                key={ath.id}
                                className={
                                  activeHere
                                    ? 'bg-blue-50/80'
                                    : scoredMatch
                                      ? 'bg-emerald-50/70'
                                      : 'hover:bg-gray-50'
                                }
                              >
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-gray-900">
                                    {ath.name}
                                    {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                  </div>
                                  <div className="text-[10px] text-gray-500 flex flex-wrap items-center gap-1.5">
                                    <span>{[ath.contingent, ath.age_group, ath.gender].filter(Boolean).join(' • ')}</span>
                                    {scoredMatch && (
                                      <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white font-black text-[9px] tabular-nums">
                                        ✓ Sudah Dinilai • {formatScore(scoredMatch.speed_kick_total_points ?? scoredMatch.final_score ?? 0)}
                                      </span>
                                    )}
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
                                    {isSK
                                      ? 'Speed Kicking'
                                      : isTwoVideos
                                        ? resolveJudgeVideoConfig('op', ath, 1, 2, 'poomsae').isSingleVideoTwoForms
                                          ? 'Poomsae • 1 Video (2 Gerakan)'
                                          : 'Poomsae • 2 Video'
                                        : 'Poomsae'}
                                  </Badge>
                                  <div className="text-[10px] text-gray-500 mt-0.5">{ath.category_name}</div>
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                                    {isTwoVideos ? (
                                      <>
                                        {([1, 2] as const).map((vNum) => {
                                          const isThisActive = activeHere && activeFormHere === vNum;
                                          const g2Time =
                                            vNum === 2 ? formatMinSecLabel(ath.form2_start_seconds) : null;
                                          return (
                                            <Button
                                              key={vNum}
                                              type="button"
                                              size="sm"
                                              onClick={() =>
                                                handleSendAthleteToJudges(ath, { activeForm: vNum })
                                              }
                                              className={`h-7 px-2 text-[11px] font-black text-white ${
                                                isThisActive
                                                  ? 'bg-emerald-600 hover:bg-emerald-700'
                                                  : 'bg-[#C8102E] hover:bg-[#9B0C23]'
                                              }`}
                                            >
                                              <Play className="w-3 h-3 mr-1" />
                                              {isThisActive
                                                ? `Aktif G${vNum}`
                                                : `Gerakan ${vNum}${g2Time ? ` (${g2Time})` : ''}`}
                                            </Button>
                                          );
                                        })}
                                      </>
                                    ) : (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={scoredMatch && !activeHere ? 'outline' : 'default'}
                                        onClick={() => handleSendAthleteToJudges(ath)}
                                        className={`h-7 px-2.5 text-[11px] font-black ${
                                          activeHere
                                            ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                            : scoredMatch
                                              ? 'border-emerald-400 bg-white text-emerald-800 hover:bg-emerald-100'
                                              : 'bg-[#C8102E] hover:bg-[#9B0C23] text-white'
                                        }`}
                                      >
                                        {activeHere ? (
                                          <>
                                            <Play className="w-3 h-3 mr-1" /> Aktif di Wasit
                                          </>
                                        ) : scoredMatch && (scoredMatch.final_score !== null || scoredMatch.speed_kick_total_points !== null) ? (
                                           <>
                                             <CheckCircle className="w-3 h-3 mr-1" /> Nilai: {formatScore(scoredMatch.speed_kick_total_points ?? scoredMatch.final_score ?? 0)}
                                           </>
                                         ) : scoredMatch ? (
                                           <>
                                             <CheckCircle className="w-3 h-3 mr-1" /> Nilai Ulang
                                           </>
                                         ) : (
                                          <>
                                            <Play className="w-3 h-3 mr-1" /> Tampilkan
                                          </>
                                        )}
                                      </Button>
                                    )}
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
      </div>
    </AdminLayout>
  );
}
