'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Tv } from 'lucide-react';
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
  isPrestasiTwoVideoTarget,
} from '@/lib/bracket-logic';
import type { ArenaCode } from '@/lib/utils';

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

function normalizeSeatPos(raw?: string): string {
  const cleaned = (raw || '').trim().toUpperCase();
  if (/^[1-5]$/.test(cleaned)) return `J${cleaned}`;
  if (/^J[1-5]$/.test(cleaned)) return cleaned;
  return cleaned;
}

function isRealJudgeName(name?: string): boolean {
  const trimmed = (name || '').trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase() === 'juri') return false;
  if (trimmed.startsWith('Juri (')) return false;
  return true;
}

export interface MiniMediaPreviewProps {
  selectedArena: ArenaCode;
  currentMatch?: Match;
  activeAthlete?: Athlete;
  settings: TournamentSettings;
  arenaRoster?: Record<string, string>;
  judgesList?: Judge[];
  hasCloudJudgesData?: boolean;
  compact?: boolean;
}

export function MiniMediaPreview({
  selectedArena,
  currentMatch,
  activeAthlete,
  settings,
  arenaRoster = {},
  judgesList = [],
  hasCloudJudgesData = false,
  compact = false,
}: MiniMediaPreviewProps) {
  const [highlightedJudges, setHighlightedJudges] = useState<Record<string, boolean>>({});
  const [scorePulse, setScorePulse] = useState(false);
  const prevScoreSnapshotRef = useRef<{
    contextKey: string;
    signatures: Record<string, string>;
  }>({ contextKey: '', signatures: {} });

  const isSpeedKick = currentMatch?.category_type === 'speed_kick';
  const isTwoForms = isPrestasiTwoVideoTarget(currentMatch, activeAthlete);
  const activeForm: 1 | 2 = isTwoForms && currentMatch?.active_form === 2 ? 2 : 1;
  const positions = MEDIA_JUDGE_POSITIONS;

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
  const allActiveJudgesSubmitted = mediaSummary.isMainScoreReady;
  const mainScoreDisplay = mediaSummary.mainScoreDisplay;

  const currentMatchId = currentMatch?.id;
  const liveScoreKey = currentMatch
    ? isSpeedKick
      ? positions
          .filter((pos) => Boolean(speedKickScores[pos]))
          .map(
            (pos) =>
              `${pos}:${speedKickScores[pos]?.submitted_at || ''}:${speedKickScores[pos]?.total_points ?? 0}`
          )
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

  const categoryTitle = (
    currentMatch?.group_name ||
    currentMatch?.category_name ||
    `LAPANGAN ${selectedArena}`
  ).toUpperCase();
  const roundLabel = formatRoundLabel(currentMatch?.round);
  const displayPoomsae1 = !isSpeedKick
    ? (activeAthlete?.poomsae_1 || '').trim() || currentMatch?.poomsae_1?.trim() || ''
    : '';
  const displayPoomsae2 =
    !isSpeedKick && isTwoForms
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

  const arenaJudges = hasCloudJudgesData
    ? judgesList.filter(
        (j) => j.assigned_arena === selectedArena && !j.is_backup && j.status === 'active'
      )
    : [];
  const refereeLine = positions
    .map((pos) => {
      const rosterName = arenaRoster[pos];
      if (isRealJudgeName(rosterName)) return `${pos}: ${rosterName.trim()}`;
      const matched = arenaJudges.find((j) => normalizeSeatPos(j.position) === pos);
      if (matched && isRealJudgeName(matched.name)) return `${pos}: ${matched.name.trim()}`;
      const submittedName = isSpeedKick
        ? speedKickScores[pos]?.judge_name
        : activeFormResult.details[pos]?.judge_name ||
          currentMatch?.scores?.form1_scores?.[pos]?.judge_name ||
          currentMatch?.scores?.form2_scores?.[pos]?.judge_name;
      if (isRealJudgeName(submittedName)) return `${pos}: ${(submittedName as string).trim()}`;
      return `${pos}: -`;
    })
    .join(' · ');

  return (
    <section
      aria-label={`Preview Layar Media Lapangan ${selectedArena}`}
      className={`h-full rounded-2xl bg-black text-white border border-neutral-800 shadow-xs flex flex-col justify-between select-none ${
        compact ? 'p-1.5 gap-1 text-[11px]' : 'p-2.5 sm:p-3 gap-2 text-xs'
      }`}
    >
      {/* Compact Header Label + Fullscreen Media Shortcut */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-1.5 min-w-0 text-[10px] font-bold text-neutral-300 tracking-wide uppercase">
          <Tv className="w-3.5 h-3.5 text-[#E51E0E] shrink-0" />
          <span className="truncate">Tampilan Media · Lapangan {selectedArena}</span>
        </div>
        <Link
          href="/media"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[10px] font-bold text-neutral-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <span>Buka Media</span>
          <ExternalLink className="w-3 h-3" />
        </Link>
      </div>

      {/* Top Red Category / Round / Act Pill */}
      <div className="w-full rounded-full bg-[#E51E0E] px-3 py-1 text-center">
        <div className="text-white font-semibold tracking-wide text-[10px] sm:text-[11px] leading-tight truncate">
          {topBannerText}
        </div>
      </div>

      {/* Main Two-Column Mini Scoreboard */}
      <div className="grid grid-cols-12 gap-2 items-stretch flex-1 min-h-0">
        {/* Left: J1 - J3 Scores */}
        <div className="col-span-5 flex flex-col rounded-lg overflow-hidden border border-neutral-900">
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
                className={`flex-1 grid grid-cols-[1fr_1.15fr_1.15fr] items-center transition-colors duration-200 ${
                  compact ? 'px-1.5 py-0.5' : 'px-2 py-1'
                } ${
                  isHighlighted
                    ? 'bg-[#1f3b1f] ring-1 ring-inset ring-[#22C55E]'
                    : isOddRow
                      ? 'bg-[#333333]'
                      : 'bg-[#0F0F0F]'
                }`}
              >
                <div className="flex flex-col min-w-0">
                  <span className={`font-bold text-[#F5F500] leading-none tracking-tight ${compact ? 'text-[11px]' : 'text-xs sm:text-sm'}`}>
                    {pos}
                  </span>
                  {hasGamjeom && detail && (
                    <span className="text-[7px] font-bold text-rose-400 leading-none mt-0.5 tabular-nums">
                      -{detail.gamjeom_penalty.toFixed(1)}
                    </span>
                  )}
                </div>

                <span
                  className={`font-bold text-[#FF1A1A] text-right tabular-nums leading-none tracking-tight ${
                    compact ? 'text-[11px]' : 'text-xs sm:text-sm'
                  } ${isCutoff ? 'line-through opacity-55' : ''}`}
                >
                  {redValue}
                </span>

                <span
                  className={`font-bold text-[#1A53FF] text-right tabular-nums leading-none tracking-tight ${
                    compact ? 'text-[11px]' : 'text-xs sm:text-sm'
                  } ${isCutoff ? 'line-through opacity-55' : ''}`}
                >
                  {blueValue}
                </span>
              </div>
            );
          })}
        </div>

        {/* Right: Athlete + Contingent + Main Green Score + Form Strip */}
        <div className="col-span-7 flex flex-col justify-between min-w-0 gap-1">
          <div className="space-y-0.5">
            <div className="w-full rounded-full bg-[#243946] px-2 py-0.5 text-center">
              <div className="text-[#F4EE26] font-semibold uppercase tracking-wide text-[10px] leading-tight truncate">
                {athleteDisplayName}
              </div>
            </div>
            <div className="w-full rounded-full bg-[#2B2F21] px-2 py-0.5 text-center">
              <div className="text-white font-medium uppercase tracking-wide text-[8px] leading-tight truncate">
                {contingentDisplay}
              </div>
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center py-0.5">
            <div
              className={`font-bold tabular-nums leading-none tracking-tight transition-transform duration-200 ${
                compact
                  ? isTwoForms && !isSpeedKick
                    ? 'text-xl'
                    : 'text-2xl'
                  : isTwoForms && !isSpeedKick
                    ? 'text-2xl sm:text-3xl'
                    : 'text-3xl sm:text-4xl'
              } ${allActiveJudgesSubmitted ? 'text-[#1DB900]' : 'text-neutral-600'} ${
                scorePulse && allActiveJudgesSubmitted ? 'scale-105' : 'scale-100'
              }`}
            >
              {mainScoreDisplay}
            </div>
          </div>

          {currentMatch && !isSpeedKick && isTwoForms ? (
            <div className="grid grid-cols-3 gap-1">
              <div
                className={`rounded-lg border px-1.5 py-0.5 text-center ${
                  activeForm === 1
                    ? 'bg-[#251314] border-[#E51E0E]'
                    : mediaSummary.form1Score !== null
                      ? 'bg-[#122616] border-emerald-600/80'
                      : 'bg-[#151515] border-neutral-800'
                }`}
              >
                <div className="text-[8px] font-extrabold uppercase text-neutral-300 leading-tight">
                  G1
                </div>
                <div
                  className={`text-[11px] font-black tabular-nums leading-tight ${
                    mediaSummary.form1Score !== null ? 'text-[#F4EE26]' : 'text-neutral-500'
                  }`}
                >
                  {mediaSummary.form1Score !== null
                    ? mediaSummary.form1Score.toFixed(2)
                    : `${mediaSummary.form1SubmittedCount}/${positions.length}`}
                </div>
              </div>

              <div
                className={`rounded-lg border px-1.5 py-0.5 text-center ${
                  activeForm === 2
                    ? 'bg-[#251314] border-[#E51E0E]'
                    : mediaSummary.form2Score !== null
                      ? 'bg-[#122616] border-emerald-600/80'
                      : 'bg-[#151515] border-neutral-800'
                }`}
              >
                <div className="text-[8px] font-extrabold uppercase text-neutral-300 leading-tight">
                  G2
                </div>
                <div
                  className={`text-[11px] font-black tabular-nums leading-tight ${
                    mediaSummary.form2Score !== null ? 'text-[#60A5FA]' : 'text-neutral-500'
                  }`}
                >
                  {mediaSummary.form2Score !== null
                    ? mediaSummary.form2Score.toFixed(2)
                    : `${mediaSummary.form2SubmittedCount}/${positions.length}`}
                </div>
              </div>

              <div
                className={`rounded-lg border px-1.5 py-0.5 text-center ${
                  mediaSummary.finalScore !== null
                    ? 'bg-[#102b12] border-[#1DB900]'
                    : 'bg-[#151515] border-neutral-800'
                }`}
              >
                <div className="text-[8px] font-extrabold uppercase text-neutral-300 leading-tight">
                  Akhir
                </div>
                <div
                  className={`text-[11px] font-black tabular-nums leading-tight ${
                    mediaSummary.finalScore !== null ? 'text-[#1DB900]' : 'text-neutral-500'
                  }`}
                >
                  {mediaSummary.finalScore !== null ? mediaSummary.finalScore.toFixed(2) : '0.00'}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-[9px] font-semibold text-neutral-400 text-center truncate tabular-nums">
              {currentMatch
                ? mediaSummary.isMainScoreReady
                  ? mediaSummary.mainScoreCaption
                  : `Menunggu nilai wasit (${mediaSummary.activeSubmittedCount}/${positions.length})`
                : 'Belum ada partai aktif'}
            </div>
          )}
        </div>
      </div>

      {/* Slim Bottom Referee Strip */}
      <div className="text-[9px] text-neutral-400 border-t border-neutral-800 pt-1 truncate tabular-nums">
        {refereeLine}
      </div>
    </section>
  );
}
