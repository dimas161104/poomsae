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
import { calculateFormScore, getMatchJudgeScoreBreakdown } from '@/lib/bracket-logic';
import { printRecapSheet } from '@/lib/export-utils';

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
  const [settings, setSettings] = useState<TournamentSettings>(() => dbService.getSettings());
  const [currentMatch, setCurrentMatch] = useState<Match | undefined>(() =>
    dbService.getCurrentMatch('A')
  );
  const [arenaMatches, setArenaMatches] = useState<Match[]>(() => dbService.getMatches('A'));
  const [athletesList, setAthletesList] = useState<Athlete[]>(() => dbService.getAthletes());
  const [judgesList, setJudgesList] = useState<Judge[]>(() => dbService.getJudges());
  const [arenaRoster, setArenaRoster] = useState<Record<string, string>>(() =>
    dbService.getArenaRoster('A')
  );
  const [highlightedJudges, setHighlightedJudges] = useState<Record<string, boolean>>({});
  const [scorePulse, setScorePulse] = useState(false);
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
  const activeForm: 1 | 2 = currentMatch?.active_form === 2 ? 2 : 1;

  // Calculate active form scores
  const form1Result = calculateFormScore(currentMatch?.scores?.form1_scores || {}, settings);
  const form2Result = calculateFormScore(currentMatch?.scores?.form2_scores || {}, settings);
  const activeFormResult = activeForm === 2 ? form2Result : form1Result;
  const speedKickScores: Record<string, SpeedKickScoreDetail> =
    currentMatch?.scores?.speed_kick_scores || {};

  // Determine judge positions to show (respects settings.judges_per_session and any submitted J4/J5)
  const configuredJudges = settings.judges_per_session === 5 ? 5 : 3;
  const submittedPositions = isSpeedKick
    ? Object.keys(speedKickScores)
    : Object.keys(activeFormResult.details);
  const maxSubmittedIdx = submittedPositions.reduce((max, pos) => {
    const num = parseInt(pos.replace(/^J/i, ''), 10);
    return Number.isFinite(num) ? Math.max(max, num) : max;
  }, 0);
  const judgesCount = Math.max(configuredJudges, maxSubmittedIdx > 3 ? 5 : 0);
  const positions = Array.from({ length: judgesCount }, (_, i) => `J${i + 1}`);

  // Compute main big green score (formatted to 2 decimals like 0.00 in the broadcast scoreboard)
  let mainScoreDisplay = '0.00';
  if (currentMatch) {
    if (isSpeedKick) {
      const speedList = Object.values(speedKickScores);
      if (speedList.length > 0) {
        const avgPts =
          currentMatch.speed_kick_total_points ??
          speedList.reduce((acc, s) => acc + (s?.total_points || 0), 0) / speedList.length;
        mainScoreDisplay = avgPts.toFixed(2);
      } else if (
        currentMatch.speed_kick_total_points !== null &&
        currentMatch.speed_kick_total_points !== undefined
      ) {
        mainScoreDisplay = currentMatch.speed_kick_total_points.toFixed(2);
      }
    } else {
      const activeSubmittedCount = Object.keys(activeFormResult.details).length;
      if (activeSubmittedCount > 0) {
        mainScoreDisplay = activeFormResult.averageScore.toFixed(2);
      } else if (
        currentMatch.final_score !== null &&
        currentMatch.final_score !== undefined &&
        currentMatch.final_score > 0
      ) {
        mainScoreDisplay = currentMatch.final_score.toFixed(2);
      }
    }
  }

  // Detect live per-judge score arrivals and trigger brief visual feedback on the updated row & total score
  const liveScoreKey = currentMatch
    ? isSpeedKick
      ? Object.entries(speedKickScores)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([pos, d]) => `${pos}:${d?.submitted_at || ''}:${d?.total_points ?? 0}`)
          .join('|')
      : Object.entries(activeFormResult.details)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(
            ([pos, d]) =>
              `${pos}:${d?.submitted_at || ''}:${d?.accuracy ?? 0}:${d?.presentation_total ?? 0}`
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
      return;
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
  const actLabel = isSpeedKick ? 'Speed Kick' : `Act ${activeForm}`;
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

  // Referee names footer line (matches "Referee : Name 1 | Name 2 | ...")
  // Priority: 1) Judge who actually submitted score on this match, 2) Live public /arena_rosters,
  // 3) Synced cloud judges (when Admin session), 4) Position fallback (J1..J5) — never stale hardcoded names
  const arenaJudges = judgesList.filter(
    (j) => j.assigned_arena === selectedArena && !j.is_backup && j.status === 'active'
  );
  const hasRealRosterOrCloudJudges =
    Object.keys(arenaRoster).length > 0 || dbService.hasCloudJudges();
  const refereeNames = positions.map((pos) => {
    const submittedName = isSpeedKick
      ? speedKickScores[pos]?.judge_name
      : activeFormResult.details[pos]?.judge_name ||
        currentMatch?.scores?.form1_scores?.[pos]?.judge_name ||
        currentMatch?.scores?.form2_scores?.[pos]?.judge_name;
    if (submittedName && !submittedName.startsWith('Juri (')) {
      return submittedName;
    }
    if (arenaRoster[pos]) {
      return arenaRoster[pos];
    }
    const matchedArenaJudge = arenaJudges.find((j) => j.position === pos);
    if (hasRealRosterOrCloudJudges && matchedArenaJudge) {
      return matchedArenaJudge.name;
    }
    return submittedName || pos;
  });

  // Top standings for standings view
  const completedStandings = arenaMatches
    .filter((m) => (m.final_score ?? 0) > 0)
    .sort((a, b) => (b.final_score ?? 0) - (a.final_score ?? 0))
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
                      ? String(speedDetail.body_kicks)
                      : '0'
                    : detail
                      ? detail.accuracy.toFixed(1)
                      : '0.0';

                  const blueValue = isSpeedKick
                    ? speedDetail
                      ? String(speedDetail.head_kicks + speedDetail.spin_head_kicks)
                      : '0'
                    : detail
                      ? formatPresentationValue(detail.presentation_total)
                      : '0.0';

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
                      <span className="font-bold text-[#F5F500] text-[clamp(1.75rem,3.8vw,4rem)] leading-none tracking-tight">
                        {pos}
                      </span>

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

                {/* Giant Bright Green Final Score */}
                <div className="flex-1 flex items-center justify-center min-h-[160px]">
                  <div
                    className={`font-bold text-[#1DB900] tabular-nums leading-none tracking-tight text-[clamp(6rem,18vw,17.5rem)] transition-transform duration-300 ${
                      scorePulse ? 'scale-105 brightness-110' : 'scale-100'
                    }`}
                  >
                    {mainScoreDisplay}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. BOTTOM GREEN REFEREE LINE */}
            <div className="w-full text-center pt-[0.6vh]">
              <p className="text-[#22C55E] font-medium tracking-wide text-[clamp(0.85rem,1.45vw,1.45rem)] leading-snug truncate">
                Referee : {refereeNames.join(' | ')}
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
                      {positions.map((pos) => (
                        <th key={pos} className="py-3 px-3 text-right">{pos}</th>
                      ))}
                      <th className="py-3 px-4 text-right">Act 1</th>
                      <th className="py-3 px-4 text-right">Act 2</th>
                      <th className="py-3 px-4 text-right">Rata-rata</th>
                    </tr>
                  </thead>
                  <tbody>
                    {completedStandings.map((m, idx) => {
                      const ath = athletesList.find((a) => a.id === m.athlete_id) || m.athlete;
                      const breakdown = getMatchJudgeScoreBreakdown(m, settings);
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
                              ? breakdown.overallAverage.toFixed(2)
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
