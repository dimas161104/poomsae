'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Maximize2,
  Minimize2,
  Download,
  LogOut,
  ArrowLeft,
  Trophy,
  Tv,
} from 'lucide-react';
import { getActiveArenaCodes, type ArenaCode } from '@/lib/utils';
import { dbService } from '@/lib/db-service';
import { clearAllSessions, getRoleSession } from '@/lib/session';
import { useFirebaseAuth } from '@/components/shared/firebase-provider';
import {
  Athlete,
  Judge,
  Match,
  SpeedKickScoreDetail,
  TournamentSettings,
} from '@/types/database';
import {
  calculateFormScore,
  computeMediaMovementSummary,
  getMatchJudgeScoreBreakdown,
  isPrestasiTwoVideoTarget,
} from '@/lib/bracket-logic';
import { printRecapSheet } from '@/lib/export-utils';

// Media display always shows 3 active judges (J1, J2, J3) — J4 and J5 are not displayed on Media
const MEDIA_JUDGE_POSITIONS = ['J1', 'J2', 'J3'] as const;

function formatRoundLabel(round?: Match['round']): string {
  if (round === 'final') return 'Final';
  if (round === 'penyisihan') return 'Penyisihan';
  if (round === 'grup') return 'Grup';
  return 'Final';
}

function formatPresentationValue(val: number): string {
  const roundedHundredths = Math.round(val * 100);
  if (roundedHundredths % 10 === 0) {
    return val.toFixed(1);
  }
  return val.toFixed(2);
}

export default function MediaProjectorPage() {
  const router = useRouter();
  const { signOutFirebase } = useFirebaseAuth();
  const [selectedArena, setSelectedArena] = useState<ArenaCode>('A');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewMode, setViewMode] = useState<'scoreboard' | 'standings'>('scoreboard');
  const [settings, setSettings] = useState<TournamentSettings>(() => ({
    id: 'default',
    name: 'Kejuaraan Taekwondo Poomsae',
    arena_count: 1,
    arena_names: ['Lapangan A'],
    judges_per_session: 3,
    has_backup_judge: true,
    forms_count: 2,
    speed_kick_punch_point: 1.0,
    speed_kick_body_point: 1.0,
    speed_kick_head_point: 2.0,
    speed_kick_spin_head_point: 2.0,
    minor_deduction: 0.1,
    major_deduction: 0.3,
    gamjeom_penalty: 0.3,
    accuracy_base: 4.0,
    presentation_max: 6.0,
    presentation_component_min: 0.5,
    presentation_component_max: 2.0,
    presentation_step: 0.05,
    cutoff_high_low: false,
    updated_at: '',
  }));
  const [currentMatch, setCurrentMatch] = useState<Match | undefined>(undefined);
  const [arenaMatches, setArenaMatches] = useState<Match[]>([]);
  const [athletesList, setAthletesList] = useState<Athlete[]>([]);
  const [judgesList, setJudgesList] = useState<Judge[]>([]);
  const [arenaRoster, setArenaRoster] = useState<Record<string, string>>({});
  const [highlightedJudges, setHighlightedJudges] = useState<Record<string, boolean>>({});
  const [scorePulse, setScorePulse] = useState(false);
  const [revealFinalScore, setRevealFinalScore] = useState(false);
  const prevScoreSnapshotRef = useRef<{
    contextKey: string;
    signatures: Record<string, string>;
  }>({ contextKey: '', signatures: {} });
  const activeArenas = getActiveArenaCodes(settings.arena_count);

  // Sync with media session on mount if arena specified
  useEffect(() => {
    const sess = getRoleSession('media');
    if (sess?.arena) {
      const targetArena = sess.arena;
      queueMicrotask(() => setSelectedArena(targetArena));
    }
  }, []);

  // Track browser fullscreen state (including Esc key exit)
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Subscribe to real-time database updates
  useEffect(() => {
    const handleSync = () => {
      const latestSettings = dbService.getSettings();
      setSettings(latestSettings);
      const validArenas = getActiveArenaCodes(latestSettings.arena_count);
      const effectiveArena = validArenas.includes(selectedArena) ? selectedArena : validArenas[0];
      if (effectiveArena !== selectedArena) {
        setSelectedArena(effectiveArena);
      }
      setCurrentMatch(dbService.getCurrentMatch(effectiveArena));
      setArenaMatches(dbService.getMatches(effectiveArena));
      setAthletesList(dbService.getAthletes());
      setJudgesList(dbService.getJudges());
      setArenaRoster(dbService.getArenaRoster(effectiveArena));
    };

    handleSync();
    const unsub = dbService.subscribe(handleSync);
    return () => unsub();
  }, [selectedArena]);

  // Dedicated single-document Firestore listener for the currently projected match
  // so every judge's submission pushes directly to the Media screen in real time
  const currentMatchId = currentMatch?.id;
  useEffect(() => {
    if (!currentMatchId) return;
    const unsubDoc = dbService.watchMatchRealtime(currentMatchId);
    return () => unsubDoc();
  }, [currentMatchId]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleLogout = async () => {
    clearAllSessions();
    await signOutFirebase();
    router.push('/login');
  };

  const activeAthlete = currentMatch
    ? athletesList.find((a) => a.id === currentMatch.athlete_id) || currentMatch.athlete
    : undefined;

  const isSpeedKick = currentMatch?.category_type === 'speed_kick';
  const isTwoForms = isPrestasiTwoVideoTarget(currentMatch, activeAthlete);
  const activeForm: 1 | 2 = isTwoForms && currentMatch?.active_form === 2 ? 2 : 1;

  // Media always displays and evaluates J1, J2, J3 only (J4 and J5 are hidden on Media)
  const positions = MEDIA_JUDGE_POSITIONS;

  // Calculate active form scores strictly from J1, J2, J3
  const form1Result = calculateFormScore(
    currentMatch?.scores?.form1_scores || {},
    settings,
    positions
  );
  const form2Result = calculateFormScore(
    currentMatch?.scores?.form2_scores || {},
    settings,
    positions
  );
  const activeFormResult = activeForm === 2 ? form2Result : form1Result;
  const speedKickScores: Record<string, SpeedKickScoreDetail> =
    currentMatch?.scores?.speed_kick_scores || {};

  const mediaSummary = computeMediaMovementSummary(
    currentMatch,
    settings,
    positions,
    activeForm,
    isTwoForms,
    Boolean(isSpeedKick)
  );
  const form2Ready = mediaSummary.form2Score !== null;

  useEffect(() => {
    if (!isTwoForms) {
      setRevealFinalScore(true);
      return;
    }
    if (!form2Ready) {
      setRevealFinalScore(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setRevealFinalScore(true);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [isTwoForms, form2Ready, currentMatch?.id]);

  const allActiveJudgesSubmitted = mediaSummary.isMainScoreReady;
  const mainScoreDisplay = mediaSummary.mainScoreDisplay;

  // Detect live per-judge score arrivals and trigger brief visual feedback on the updated row & total score
  const liveScoreKey = currentMatch
    ? isSpeedKick
      ? positions
          .filter((pos) => Boolean(speedKickScores[pos]))
          .map((pos) => `${pos}:${speedKickScores[pos]?.submitted_at || ''}:${speedKickScores[pos]?.total_points ?? 0}`)
          .join('|')
      : positions
          .filter((pos) => Boolean(activeFormResult.details[pos]))
          .map(
            (pos) =>
              `${pos}:${activeFormResult.details[pos]?.submitted_at || ''}:${activeFormResult.details[pos]?.accuracy ?? 0}:${activeFormResult.details[pos]?.presentation_total ?? 0}:${activeFormResult.details[pos]?.gamjeom_penalty ?? 0}`
          )
          .join('|')
    : '';

  useEffect(() => {
    const contextKey = `${currentMatchId || 'none'}:${activeForm}:${isSpeedKick ? 'sk' : 'pm'}`;
    const currentSignatures: Record<string, string> = {};
    if (liveScoreKey) {
      liveScoreKey.split('|').forEach((entry) => {
        const idx = entry.indexOf(':');
        if (idx > 0) {
          currentSignatures[entry.slice(0, idx)] = entry.slice(idx + 1);
        }
      });
    }

    const prev = prevScoreSnapshotRef.current;
    if (prev.contextKey !== contextKey) {
      prevScoreSnapshotRef.current = { contextKey, signatures: currentSignatures };
      const resetTimer = window.setTimeout(() => {
        setHighlightedJudges({});
        setScorePulse(false);
        if (prev.contextKey !== '') {
          // Automatically return Media back to initial scoreboard screen on match/video transition
          setViewMode('scoreboard');
        }
      }, 0);
      return () => window.clearTimeout(resetTimer);
    }

    const newlyUpdated: string[] = [];
    for (const [pos, sig] of Object.entries(currentSignatures)) {
      if (prev.signatures[pos] !== sig) {
        newlyUpdated.push(pos);
      }
    }

    prevScoreSnapshotRef.current = { contextKey, signatures: currentSignatures };

    if (newlyUpdated.length === 0) return;

    const highlightTimer = window.setTimeout(() => {
      setHighlightedJudges((curr) => {
        const next = { ...curr };
        newlyUpdated.forEach((pos) => {
          next[pos] = true;
        });
        return next;
      });
      setScorePulse(true);
    }, 0);

    const clearTimer = window.setTimeout(() => {
      setHighlightedJudges((curr) => {
        const next = { ...curr };
        newlyUpdated.forEach((pos) => {
          delete next[pos];
        });
        return next;
      });
      setScorePulse(false);
    }, 1100);

    return () => {
      window.clearTimeout(highlightTimer);
      window.clearTimeout(clearTimer);
    };
  }, [currentMatchId, activeForm, isSpeedKick, liveScoreKey]);

  // Build top red banner text: "CATEGORY | Round | Act X"
  const categoryTitle = (
    currentMatch?.group_name ||
    currentMatch?.category_name ||
    `LAPANGAN ${selectedArena}`
  ).toUpperCase();
  const roundLabel = formatRoundLabel(currentMatch?.round);
  const displayPoomsae1 = !isSpeedKick
    ? (activeAthlete?.poomsae_1 || '').trim() || currentMatch?.poomsae_1?.trim() || ''
    : '';
  const displayPoomsae2 = !isSpeedKick && isTwoForms
    ? (activeAthlete?.poomsae_2 || '').trim() || currentMatch?.poomsae_2?.trim() || ''
    : '';
  const activePoomsaeName = !isSpeedKick
    ? activeForm === 2
      ? displayPoomsae2
      : displayPoomsae1
    : '';
  const actLabel = isSpeedKick
    ? 'Speed Kick'
    : activePoomsaeName
      ? `Gerakan ${activeForm} • ${activePoomsaeName}`
      : `Gerakan ${activeForm}`;
  const topBannerText = currentMatch
    ? `${categoryTitle} | ${roundLabel} | ${actLabel}`
    : `LAPANGAN ${selectedArena} | MENUNGGU PARTAI`;

  // Athlete display name & contingent
  const athleteDisplayName = activeAthlete
    ? activeAthlete.athlete2_name
      ? `${activeAthlete.name} & ${activeAthlete.athlete2_name}`.toUpperCase()
      : activeAthlete.name.toUpperCase()
    : 'MENUNGGU ATLET';
  const contingentDisplay = (
    activeAthlete?.contingent ||
    activeAthlete?.province ||
    settings.organizer ||
    '-'
  ).toUpperCase();

  // Referee names footer line — strictly matched to on-duty J1, J2, J3 for this arena.
  // Priority per seat (J1, J2, J3):
  // 1) Live /arena_rosters for selectedArena (updated whenever J1/J2/J3 logs in, switches arena, submits, or Admin updates Master Wasit)
  // 2) Cloud-synced Master Wasit assigned to selectedArena & seat (ONLY when cloud judges are loaded — never leak DEFAULT_JUDGES)
  // 3) Judge name recorded on the current match's submitted score for that seat
  // 4) '-' when no referee is currently assigned/logged in for that seat
  const normalizeSeatPos = (raw?: string): string => {
    const cleaned = (raw || '').trim().toUpperCase();
    if (/^[1-5]$/.test(cleaned)) return `J${cleaned}`;
    if (/^J[1-5]$/.test(cleaned)) return cleaned;
    return cleaned;
  };
  const isRealJudgeName = (name?: string): boolean => {
    const trimmed = (name || '').trim();
    if (!trimmed) return false;
    if (trimmed.toLowerCase() === 'juri') return false;
    if (trimmed.startsWith('Juri (')) return false;
    return true;
  };
  const hasCloudJudgesData = dbService.hasCloudJudges();
  const arenaJudges = hasCloudJudgesData
    ? judgesList.filter(
        (j) => j.assigned_arena === selectedArena && !j.is_backup && j.status === 'active'
      )
    : [];
  const refereeEntries = positions.map((pos) => {
    const rosterName = arenaRoster[pos];
    if (isRealJudgeName(rosterName)) {
      return { pos, name: rosterName.trim() };
    }
    const matchedArenaJudge = arenaJudges.find((j) => normalizeSeatPos(j.position) === pos);
    if (matchedArenaJudge && isRealJudgeName(matchedArenaJudge.name)) {
      return { pos, name: matchedArenaJudge.name.trim() };
    }
    const submittedName = isSpeedKick
      ? speedKickScores[pos]?.judge_name
      : activeFormResult.details[pos]?.judge_name ||
        currentMatch?.scores?.form1_scores?.[pos]?.judge_name ||
        currentMatch?.scores?.form2_scores?.[pos]?.judge_name;
    if (isRealJudgeName(submittedName)) {
      return { pos, name: (submittedName as string).trim() };
    }
    return { pos, name: '-' };
  });
  const refereeDisplayLine = refereeEntries
    .map(({ pos, name }) => `${pos}: ${name}`)
    .join('  |  ');

  // Top standings for standings view (only include matches where all 3 judges submitted or match is finished)
  const completedStandings = arenaMatches
    .map((m) => {
      const breakdown = getMatchJudgeScoreBreakdown(m, settings, positions);
      const isMatchSpeed = m.category_type === 'speed_kick';
      const liveAth = athletesList.find((a) => a.id === m.athlete_id) || m.athlete;
      const matchRequiresTwoVideos = isPrestasiTwoVideoTarget(m, liveAth);
      const allThreeDone = isMatchSpeed
        ? positions.every((pos) => Boolean(m.scores?.speed_kick_scores?.[pos]))
        : matchRequiresTwoVideos
          ? positions.every((pos) => Boolean(m.scores?.form1_scores?.[pos])) &&
            positions.every((pos) => Boolean(m.scores?.form2_scores?.[pos]))
          : positions.every((pos) => Boolean(m.scores?.form1_scores?.[pos]));
      return { match: m, breakdown, allThreeDone };
    })
    .filter(({ match, breakdown, allThreeDone }) => (allThreeDone || match.status === 'selesai') && (breakdown.overallAverage ?? 0) > 0)
    .sort((a, b) => (b.breakdown.overallAverage ?? 0) - (a.breakdown.overallAverage ?? 0))
    .slice(0, 10);

  return (
    <div className="min-h-screen h-screen bg-black text-white flex flex-col overflow-hidden select-none">
      {/* Slim dark operator bar — hidden automatically in Fullscreen so projection is 100% pure */}
      {!isFullscreen && (
        <header className="shrink-0 bg-neutral-950 border-b border-neutral-800 px-3 sm:px-5 h-11 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-bold text-neutral-300 hover:text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Beranda</span>
            </Link>

            <div className="flex items-center bg-neutral-900 p-0.5 rounded-md border border-neutral-800">
              {activeArenas.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSelectedArena(code)}
                  className={`px-2.5 h-6 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedArena === code
                      ? 'bg-[#E51E0E] text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Lap {code}
                </button>
              ))}
            </div>

            <div className="flex items-center bg-neutral-900 p-0.5 rounded-md border border-neutral-800">
              <button
                type="button"
                onClick={() => setViewMode('scoreboard')}
                className={`px-2.5 h-6 rounded text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'scoreboard'
                    ? 'bg-neutral-700 text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Tv className="h-3 w-3" />
                <span>Papan Nilai</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('standings')}
                className={`px-2.5 h-6 rounded text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'standings'
                    ? 'bg-neutral-700 text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Trophy className="h-3 w-3" />
                <span>Klasemen</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="h-7 px-2.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Layar Penuh</span>
            </button>

            <button
              type="button"
              onClick={() => printRecapSheet(arenaMatches, settings, selectedArena)}
              className="h-7 px-2.5 rounded-md bg-[#E51E0E] hover:bg-[#c5180a] text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Cetak Skor</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="h-7 px-2.5 rounded-md bg-neutral-900 hover:bg-red-950 text-neutral-300 hover:text-red-300 border border-neutral-800 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Keluar"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Keluar</span>
            </button>
          </div>
        </header>
      )}

      {/* ==================================================================== */}
      {/* SCOREBOARD MODE — OFFICIAL BROADCAST / ARENA LED SCOREBOARD LAYOUT   */}
      {/* ==================================================================== */}
      {viewMode === 'scoreboard' ? (
        <main className="flex-1 bg-black flex flex-col justify-center px-[4vw] py-[3.5vh] overflow-hidden">
          <div className="w-full max-w-[1680px] mx-auto flex flex-col gap-[1.8vh] flex-1 max-h-[82vh] justify-center">
            {/* 1. TOP RED CATEGORY / ROUND / ACT BAR */}
            <div className="w-full rounded-full bg-[#E51E0E] px-6 py-[1.1vh] text-center shadow-sm">
              <h1 className="text-white font-semibold tracking-wide text-[clamp(0.95rem,1.9vw,1.9rem)] leading-tight truncate">
                {topBannerText}
              </h1>
            </div>

            {/* 2. TWO-COLUMN MAIN SCOREBOARD BODY */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-[1.6vw] items-stretch flex-1 min-h-0">
              {/* LEFT PANEL: J1..Jn SCORES (Yellow label | Red Accuracy | Blue Presentation) */}
              <div className="lg:col-span-4 xl:col-span-3 flex flex-col justify-stretch overflow-hidden">
                {positions.map((pos, idx) => {
                  const detail = activeFormResult.details[pos];
                  const speedDetail = speedKickScores[pos];
                  const isCutoff = !isSpeedKick && Boolean(detail?.is_highest || detail?.is_lowest);
                  const isOddRow = idx % 2 === 0;

                  const redValue = isSpeedKick
                    ? speedDetail
                      ? String(
                          (speedDetail.punches || 0) +
                            (speedDetail.body_kicks || 0) +
                            (speedDetail.head_kicks || 0) +
                            (speedDetail.spin_head_kicks || 0)
                        )
                      : '0'
                    : detail
                      ? formatPresentationValue(detail.accuracy)
                      : '0.0';

                  const blueValue = isSpeedKick
                    ? speedDetail
                      ? speedDetail.total_points.toFixed(1)
                      : '0.0'
                    : detail
                      ? formatPresentationValue(detail.presentation_total)
                      : '0.0';

                  const hasGamjeom = !isSpeedKick && Boolean(detail && detail.gamjeom_penalty > 0);
                  const isHighlighted = Boolean(highlightedJudges[pos]);

                  return (
                    <div
                      key={pos}
                      className={`flex-1 grid grid-cols-[1fr_1.15fr_1.15fr] items-center px-[1.4vw] py-[1vh] transition-all duration-300 ${
                        isHighlighted
                          ? 'bg-[#1f3b1f] ring-2 ring-inset ring-[#22C55E]'
                          : isOddRow
                            ? 'bg-[#333333]'
                            : 'bg-[#0F0F0F]'
                      }`}
                    >
                      <div className="flex flex-col">
                        <span className="font-bold text-[#F5F500] text-[clamp(1.75rem,3.8vw,4rem)] leading-none tracking-tight">
                          {pos}
                        </span>
                        {hasGamjeom && detail && (
                          <span className="text-[clamp(0.65rem,1vw,0.95rem)] font-bold text-rose-400 mt-1 tabular-nums">
                            GJ -{detail.gamjeom_penalty.toFixed(1)}
                          </span>
                        )}
                      </div>

                      <span
                        className={`font-bold text-[#FF1A1A] text-right tabular-nums text-[clamp(1.75rem,3.8vw,4rem)] leading-none tracking-tight transition-transform duration-300 ${
                          isCutoff ? 'line-through opacity-55' : ''
                        } ${isHighlighted ? 'scale-105' : ''}`}
                      >
                        {redValue}
                      </span>

                      <span
                        className={`font-bold text-[#1A53FF] text-right tabular-nums text-[clamp(1.75rem,3.8vw,4rem)] leading-none tracking-tight transition-transform duration-300 ${
                          isCutoff ? 'line-through opacity-55' : ''
                        } ${isHighlighted ? 'scale-105' : ''}`}
                      >
                        {blueValue}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* RIGHT PANEL: ATHLETE CAPSULE + CONTINGENT CAPSULE + GIANT GREEN SCORE */}
              <div className="lg:col-span-8 xl:col-span-9 flex flex-col min-h-0">
                {/* Athlete Name Pill (Dark Steel Blue bg, Yellow text) */}
                <div className="w-full rounded-full bg-[#243946] px-8 py-[1.4vh] text-center">
                  <div className="text-[#F4EE26] font-semibold uppercase tracking-wide text-[clamp(1.35rem,3.1vw,3.3rem)] leading-tight truncate">
                    {athleteDisplayName}
                  </div>
                </div>

                {/* Contingent / Club Pill (Dark Olive-Charcoal bg, White text) */}
                <div className="w-full rounded-full bg-[#2B2F21] px-8 py-[1.1vh] text-center mt-[1.1vh]">
                  <div className="text-white font-medium uppercase tracking-wide text-[clamp(1.05rem,2.4vw,2.5rem)] leading-tight truncate">
                    {contingentDisplay}
                  </div>
                </div>

                {/* Giant Bright Green Score + Persistent Per-Movement Breakdown (Gerakan 1 & Gerakan 2) */}
                <div className="flex-1 flex flex-col items-center justify-center min-h-[150px] gap-[1.1vh] py-[0.5vh]">
                  <div
                    className={`font-bold tabular-nums leading-none tracking-tight transition-all duration-300 ${
                      isTwoForms && !isSpeedKick
                        ? 'text-[clamp(3.75rem,11.5vw,11.5rem)]'
                        : 'text-[clamp(4.75rem,14.5vw,15rem)]'
                    } ${
                      allActiveJudgesSubmitted
                        ? 'text-[#1DB900]'
                        : 'text-neutral-600'
                    } ${scorePulse && allActiveJudgesSubmitted ? 'scale-105 brightness-110' : 'scale-100'}`}
                  >
                    {mainScoreDisplay}
                  </div>

                  {/* Per-Movement Score Strip — always displays Gerakan 1, Gerakan 2, and Nilai Akhir for 2-movement matches */}
                  {currentMatch && !isSpeedKick && isTwoForms && (
                    <div className="w-full max-w-4xl grid grid-cols-3 gap-[1vw] pt-[0.6vh]">
                      {/* GERAKAN 1 */}
                      <div
                        className={`rounded-2xl border-2 px-4 py-[1vh] text-center transition-all ${
                          activeForm === 1
                            ? 'bg-[#251314] border-[#E51E0E] shadow-md'
                            : mediaSummary.form1Score !== null
                              ? 'bg-[#122616] border-emerald-600/80'
                              : 'bg-[#151515] border-neutral-800'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1.5 text-[clamp(0.65rem,1vw,0.95rem)] font-extrabold uppercase tracking-wider text-neutral-300">
                          <span>Gerakan 1</span>
                          {activeForm === 1 && (
                            <span className="px-1.5 py-0.2 rounded bg-[#E51E0E] text-white text-[0.75em]">
                              AKTIF
                            </span>
                          )}
                        </div>
                        {displayPoomsae1 && (
                          <div className="text-[clamp(0.65rem,0.95vw,0.95rem)] font-bold text-[#F4EE26]/90 truncate mt-0.5">
                            {displayPoomsae1}
                          </div>
                        )}
                        <div
                          className={`font-black tabular-nums leading-tight mt-0.5 text-[clamp(1.6rem,3.4vw,3.4rem)] ${
                            mediaSummary.form1Score !== null ? 'text-[#F4EE26]' : 'text-neutral-600'
                          }`}
                        >
                          {mediaSummary.form1Score !== null
                            ? mediaSummary.form1Score.toFixed(2)
                            : '0.00'}
                        </div>
                        <div className="text-[clamp(0.6rem,0.85vw,0.8rem)] font-semibold text-neutral-400 tabular-nums">
                          {mediaSummary.form1Score !== null
                            ? `Ak ${form1Result.accuracyAvg.toFixed(2)} • Pr ${form1Result.presentationAvg.toFixed(2)}`
                            : `${mediaSummary.form1SubmittedCount}/${positions.length} Juri`}
                        </div>
                      </div>

                      {/* GERAKAN 2 */}
                      <div
                        className={`rounded-2xl border-2 px-4 py-[1vh] text-center transition-all ${
                          activeForm === 2
                            ? 'bg-[#251314] border-[#E51E0E] shadow-md'
                            : mediaSummary.form2Score !== null
                              ? 'bg-[#122616] border-emerald-600/80'
                              : 'bg-[#151515] border-neutral-800'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1.5 text-[clamp(0.65rem,1vw,0.95rem)] font-extrabold uppercase tracking-wider text-neutral-300">
                          <span>Gerakan 2</span>
                          {activeForm === 2 && (
                            <span className="px-1.5 py-0.2 rounded bg-[#E51E0E] text-white text-[0.75em]">
                              AKTIF
                            </span>
                          )}
                        </div>
                        {displayPoomsae2 && (
                          <div className="text-[clamp(0.65rem,0.95vw,0.95rem)] font-bold text-[#60A5FA]/90 truncate mt-0.5">
                            {displayPoomsae2}
                          </div>
                        )}
                        <div
                          className={`font-black tabular-nums leading-tight mt-0.5 text-[clamp(1.6rem,3.4vw,3.4rem)] ${
                            mediaSummary.form2Score !== null ? 'text-[#60A5FA]' : 'text-neutral-600'
                          }`}
                        >
                          {mediaSummary.form2Score !== null
                            ? mediaSummary.form2Score.toFixed(2)
                            : '0.00'}
                        </div>
                        <div className="text-[clamp(0.6rem,0.85vw,0.8rem)] font-semibold text-neutral-400 tabular-nums">
                          {mediaSummary.form2Score !== null
                            ? `Ak ${form2Result.accuracyAvg.toFixed(2)} • Pr ${form2Result.presentationAvg.toFixed(2)}`
                            : `${mediaSummary.form2SubmittedCount}/${positions.length} Juri`}
                        </div>
                      </div>

                      {/* NILAI AKHIR (RATA-RATA 2 GERAKAN) */}
                      <div
                        className={`rounded-2xl border-2 px-4 py-[1vh] text-center transition-all ${
                          revealFinalScore && mediaSummary.finalScore !== null
                            ? 'bg-[#102b12] border-[#1DB900] shadow-md'
                            : 'bg-[#151515] border-neutral-800'
                        }`}
                      >
                        <div className="text-[clamp(0.65rem,1vw,0.95rem)] font-extrabold uppercase tracking-wider text-neutral-300">
                          Nilai Akhir
                        </div>
                        <div
                          className={`font-black tabular-nums leading-tight mt-0.5 text-[clamp(1.6rem,3.4vw,3.4rem)] ${
                            revealFinalScore && mediaSummary.finalScore !== null ? 'text-[#1DB900]' : 'text-neutral-600'
                          }`}
                        >
                          {revealFinalScore && mediaSummary.finalScore !== null
                            ? mediaSummary.finalScore.toFixed(2)
                            : form2Ready ? 'Menunggu...' : '0.00'}
                        </div>
                        {revealFinalScore && mediaSummary.finalScore !== null && (
                          <div className="text-[clamp(0.6rem,0.85vw,0.8rem)] font-semibold text-neutral-400">
                            Rata-rata 2 Gerakan
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 3. BOTTOM GREEN REFEREE LINE */}
            <div className="w-full text-center pt-[0.6vh]">
              <p className="text-[#22C55E] font-medium tracking-wide text-[clamp(0.85rem,1.45vw,1.45rem)] leading-snug truncate">
                Referee : {refereeDisplayLine}
              </p>
            </div>
          </div>
        </main>
      ) : (
        /* ================================================================== */
        /* STANDINGS MODE — DARK HIGH-CONTRAST KLASEMEN LAPANGAN              */
        /* ================================================================== */
        <main className="flex-1 bg-black p-6 overflow-y-auto">
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="rounded-full bg-[#E51E0E] px-6 py-2.5 text-center">
              <h2 className="text-white font-bold text-lg tracking-wide uppercase">
                KLASEMEN SEMENTARA · LAPANGAN {selectedArena} · {settings.name}
              </h2>
            </div>

            <div className="border border-neutral-800 bg-[#0F0F0F] overflow-hidden">
              {completedStandings.length === 0 ? (
                <div className="p-12 text-center text-neutral-400 text-sm">
                  Belum ada partai yang memiliki nilai di Lapangan {selectedArena}.
                </div>
              ) : (
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#243946] text-[#F4EE26] uppercase text-xs font-bold">
                      <th className="py-3 px-4">Rank</th>
                      <th className="py-3 px-4">Partai</th>
                      <th className="py-3 px-4">Nama Atlet</th>
                      <th className="py-3 px-4">Kontingen</th>
                      <th className="py-3 px-4">Kategori</th>
                      {refereeEntries.map(({ pos, name }) => (
                        <th
                          key={pos}
                          className="py-3 px-3 text-right"
                          title={name !== '-' ? `${pos}: ${name}` : pos}
                        >
                          {pos}
                        </th>
                      ))}
                      <th className="py-3 px-4 text-right">Gerakan 1</th>
                      <th className="py-3 px-4 text-right">Gerakan 2</th>
                      <th className="py-3 px-4 text-right">Rata-rata</th>
                    </tr>
                  </thead>
                  <tbody>
                    {completedStandings.map(({ match: m, breakdown }, idx) => {
                      const ath = athletesList.find((a) => a.id === m.athlete_id) || m.athlete;
                      return (
                        <tr
                          key={m.id}
                          className={idx % 2 === 0 ? 'bg-[#1D1D1D]' : 'bg-[#0F0F0F]'}
                        >
                          <td className="py-3 px-4 font-bold text-[#F5F500] tabular-nums">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 text-neutral-300 tabular-nums">
                            #{m.match_number}
                          </td>
                          <td className="py-3 px-4 font-bold text-white uppercase">
                            {ath?.name}
                            {ath?.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                          </td>
                          <td className="py-3 px-4 text-neutral-300 uppercase">
                            {ath?.contingent || '-'}
                          </td>
                          <td className="py-3 px-4 text-neutral-300">
                            {m.group_name || m.category_name}
                          </td>
                          {positions.map((pos) => {
                            const j = breakdown.perJudge.find((item) => item.position === pos);
                            return (
                              <td
                                key={pos}
                                className="py-3 px-3 text-right font-semibold text-neutral-200 tabular-nums"
                                title={j?.judgeName || pos}
                              >
                                {j && j.hasScore
                                  ? breakdown.isSpeedKick
                                    ? (j.speedKickPoints ?? 0).toFixed(1)
                                    : (j.combinedScore ?? 0).toFixed(2)
                                  : '-'}
                              </td>
                            );
                          })}
                          <td className="py-3 px-4 text-right font-bold text-[#FF4D4D] tabular-nums">
                            {breakdown.form1Average !== null
                              ? breakdown.form1Average.toFixed(2)
                              : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-[#4D79FF] tabular-nums">
                            {breakdown.form2Average !== null
                              ? breakdown.form2Average.toFixed(2)
                              : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-extrabold text-[#1DB900] text-lg tabular-nums">
                            {breakdown.overallAverage !== null
                              ? breakdown.isSpeedKick
                                ? breakdown.overallAverage.toFixed(2)
                                : breakdown.overallAverage.toFixed(2)
                              : '0.00'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
