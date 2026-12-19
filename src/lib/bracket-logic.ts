import { Match, Athlete, TournamentSettings, ScoreDetail, BracketDrawing } from '@/types/database';
import { parseYouTubeTimestampSeconds } from './utils';

function roundTo2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundTo3(value: number): number {
  return roundTo2(value);
}

/**
 * Determine whether a match or athlete requires 2 videos (Video 1 & Video 2):
 * - Speed Kicking: always 1 video
 * - ALL Prestasi level Poomsae (all age groups, Recognized & Freestyle): ALWAYS 2 videos
 * - Pemula / Festival: 1 video (unless an explicit second video URL is provided)
 */
export function isPrestasiTwoVideoTarget(
  matchOrAthlete?: {
    category_type?: string | null;
    level?: string | null;
    forms_count?: number;
    active_form?: number;
    scores?: {
      form2_scores?: Record<string, unknown>;
    } | null;
    athlete?: {
      category_type?: string | null;
      level?: string | null;
      youtube_url_2?: string | null;
    } | null;
    youtube_url_2?: string | null;
  } | null,
  liveAthlete?: {
    category_type?: string | null;
    level?: string | null;
    youtube_url_2?: string | null;
  } | null
): boolean {
  if (!matchOrAthlete && !liveAthlete) return false;
  const catType = (
    matchOrAthlete?.category_type ||
    liveAthlete?.category_type ||
    matchOrAthlete?.athlete?.category_type ||
    ''
  ).toLowerCase();
  if (catType === 'speed_kick') return false;

  const level = (
    matchOrAthlete?.level ||
    liveAthlete?.level ||
    matchOrAthlete?.athlete?.level ||
    ''
  ).toLowerCase();

  if (level === 'prestasi' || catType === 'prestasi') {
    return true;
  }

  // If Operator explicitly activated Gerakan 2 (active_form=2) or Form 2 scores exist on a Poomsae match
  if (
    matchOrAthlete?.active_form === 2 ||
    (matchOrAthlete?.scores?.form2_scores &&
      Object.keys(matchOrAthlete.scores.form2_scores).length > 0)
  ) {
    return true;
  }

  const hasSecondUrl = Boolean(
    (liveAthlete?.youtube_url_2 || '').trim() ||
      (matchOrAthlete?.youtube_url_2 || '').trim() ||
      (matchOrAthlete?.athlete?.youtube_url_2 || '').trim()
  );
  return hasSecondUrl;
}

export function getRequiredFormsCount(
  matchOrAthlete?: Parameters<typeof isPrestasiTwoVideoTarget>[0],
  liveAthlete?: Parameters<typeof isPrestasiTwoVideoTarget>[1]
): 1 | 2 {
  return isPrestasiTwoVideoTarget(matchOrAthlete, liveAthlete) ? 2 : 1;
}

export const POOMSAE_TAEGEUK_SUGGESTIONS = [
  'Taegeuk 1 Jang',
  'Taegeuk 2 Jang',
  'Taegeuk 3 Jang',
  'Taegeuk 4 Jang',
  'Taegeuk 5 Jang',
  'Taegeuk 6 Jang',
  'Taegeuk 7 Jang',
  'Taegeuk 8 Jang',
  'Koryo',
  'Keumgang',
  'Taebaek',
  'Pyongwon',
  'Sipjin',
  'Jitae',
  'Chonkwon',
  'Hansu',
  'Ilyeo',
  'Freestyle Poomsae',
] as const;

export function resolveAthletePoomsaeNames(
  athlete?: {
    category_type?: string | null;
    category_name?: string | null;
    level?: string | null;
    poomsae_1?: string | null;
    poomsae_2?: string | null;
    youtube_url_2?: string | null;
    active_form?: number;
  } | null,
  formsCountOverride?: 1 | 2
): { poomsae_1: string; poomsae_2?: string } {
  const isSpeedKick = (athlete?.category_type || '').toLowerCase() === 'speed_kick';
  if (isSpeedKick) {
    return { poomsae_1: 'Speed Kicking 60 Detik', poomsae_2: undefined };
  }

  const formsCount: 1 | 2 = formsCountOverride ?? getRequiredFormsCount(athlete);
  const isFreestyle = getPoomsaeStyle(athlete?.category_name) === 'Freestyle';
  const isPemula =
    (athlete?.level || '').toLowerCase() === 'pemula' ||
    (athlete?.category_type || '').toLowerCase() === 'festival';

  const default1 = isFreestyle
    ? formsCount === 2
      ? 'Freestyle Video 1'
      : 'Freestyle Poomsae'
    : isPemula
      ? 'Taegeuk 1 Jang'
      : 'Koryo';

  const default2 = isFreestyle
    ? 'Freestyle Video 2'
    : isPemula
      ? 'Taegeuk 2 Jang'
      : 'Taegeuk 8 Jang';

  const custom1 = (athlete?.poomsae_1 || '').trim().slice(0, 120);
  const custom2 = (athlete?.poomsae_2 || '').trim().slice(0, 120);

  return {
    poomsae_1: custom1 || default1,
    poomsae_2: formsCount === 2 ? custom2 || default2 : undefined,
  };
}

/**
 * Resolve the Judge Console scoring mode strictly from the Operator-selected active match
 * (and live athlete fallback). Returns 'speed_kick' when the active match/athlete is Speed Kicking,
 * otherwise 'poomsae'.
 */
export function resolveJudgeScoringMode(
  match?: {
    category_type?: string | null;
    category_name?: string | null;
    group_name?: string | null;
    poomsae_1?: string | null;
    athlete?: {
      category_type?: string | null;
      category_name?: string | null;
    } | null;
  } | null,
  liveAthlete?: {
    category_type?: string | null;
    category_name?: string | null;
  } | null
): 'poomsae' | 'speed_kick' {
  if (!match) return 'poomsae';

  const typeCandidates = [
    match.category_type,
    liveAthlete?.category_type,
    match.athlete?.category_type,
  ];
  for (const raw of typeCandidates) {
    const normalized = (raw || '').trim().toLowerCase();
    if (
      normalized === 'speed_kick' ||
      normalized === 'speed_kicking' ||
      normalized === 'speedkick'
    ) {
      return 'speed_kick';
    }
    if (
      normalized === 'prestasi' ||
      normalized === 'festival' ||
      normalized === 'poomsae'
    ) {
      return 'poomsae';
    }
  }

  const textHints = [
    match.category_name,
    match.group_name,
    match.poomsae_1,
    liveAthlete?.category_name,
    match.athlete?.category_name,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (textHints.includes('speed kick') || textHints.includes('speedkick')) {
    return 'speed_kick';
  }

  return 'poomsae';
}

export interface ResolvedJudgeVideo {
  videoUrl: string | null;
  hasSeparateSecondVideo: boolean;
  /** True when a 2-form Poomsae athlete uses 1 single video containing both movements */
  isSingleVideoTwoForms: boolean;
  /** Optional start timestamp in seconds (> 0) for the active form */
  startSeconds: number | null;
  /**
   * Stable iframe key:
   * - For single-video 2-forms WITHOUT a Gerakan 2 start timestamp, omits activeForm so the video never reloads.
   * - When Gerakan 2 has a configured start timestamp (> 0), differentiates Form 1 & Form 2 (with -s<sec>) so YouTube seeks directly to the Gerakan 2 timestamp.
   */
  iframeKey: string;
}

/**
 * Resolve the active YouTube URL, start timestamp, and iframe key for Judge Console.
 * - If a 2-form Poomsae athlete has 2 distinct YouTube URLs, Form 1 plays url1 and Form 2 plays url2.
 * - If a 2-form Poomsae athlete only has 1 YouTube URL:
 *   - Without `form2_start_seconds`, both Form 1 and Form 2 play url1 with an IDENTICAL iframeKey so the video never restarts.
 *   - With `form2_start_seconds > 0`, Form 2 loads url1 at `start=form2_start_seconds` so the video automatically jumps to Gerakan 2.
 */
export function resolveJudgeVideoConfig(
  matchId: string | undefined | null,
  athlete:
    | {
        youtube_url?: string | null;
        youtube_url_2?: string | null;
        form2_start_seconds?: number | null;
      }
    | undefined
    | null,
  activeForm: 1 | 2,
  formsCount: 1 | 2,
  mode: 'poomsae' | 'speed_kick'
): ResolvedJudgeVideo {
  const url1 = (athlete?.youtube_url || '').trim() || null;
  const url2Raw = (athlete?.youtube_url_2 || '').trim() || null;
  const hasSeparateSecondVideo = Boolean(url2Raw && url2Raw !== url1);
  const isSingleVideoTwoForms =
    mode === 'poomsae' && formsCount === 2 && Boolean(url1) && !hasSeparateSecondVideo;

  const explicitForm2Start =
    mode === 'poomsae' &&
    formsCount === 2 &&
    typeof athlete?.form2_start_seconds === 'number' &&
    Number.isFinite(athlete.form2_start_seconds) &&
    athlete.form2_start_seconds > 0
      ? Math.min(7200, Math.round(athlete.form2_start_seconds))
      : null;

  const resolvedForm2Start =
    explicitForm2Start ??
    (hasSeparateSecondVideo ? parseYouTubeTimestampSeconds(url2Raw) : null);

  const isForm2Active = mode === 'poomsae' && formsCount === 2 && activeForm === 2;
  const videoUrl = isForm2Active
    ? hasSeparateSecondVideo
      ? url2Raw
      : url1
    : url1;

  const startSeconds = isForm2Active
    ? resolvedForm2Start
    : parseYouTubeTimestampSeconds(url1);

  const hasForm2Jump = mode === 'poomsae' && formsCount === 2 && Boolean(resolvedForm2Start);

  const iframeKey =
    isSingleVideoTwoForms && !hasForm2Jump
      ? `${matchId || 'none'}-single-${videoUrl || 'empty'}`
      : `${matchId || 'none'}-f${activeForm}-${videoUrl || 'empty'}${
          startSeconds ? `-s${startSeconds}` : ''
        }`;

  return {
    videoUrl,
    hasSeparateSecondVideo,
    isSingleVideoTwoForms,
    startSeconds,
    iframeKey,
  };
}

export interface MediaMovementSummary {
  form1Score: number | null;
  form2Score: number | null;
  finalScore: number | null;
  form1SubmittedCount: number;
  form2SubmittedCount: number;
  activeSubmittedCount: number;
  isMainScoreReady: boolean;
  mainScoreDisplay: string;
  mainScoreCaption: string;
}

/**
 * Compute consistent per-movement (Gerakan 1 & Gerakan 2) and final score display state for Media Projector.
 * - Strictly reveals a movement's score ONLY after ALL active judges (e.g. J1, J2, J3) submit for that movement.
 * - Retains Gerakan 1 score even after Operator switches to Gerakan 2 (and vice versa).
 * - Reveals combined Nilai Akhir (average of Gerakan 1 & 2) once both movements are completed by all judges.
 */
export function computeMediaMovementSummary(
  match: Match | undefined | null,
  settings: TournamentSettings,
  positions: readonly string[],
  activeForm: 1 | 2,
  isTwoForms: boolean,
  isSpeedKick: boolean
): MediaMovementSummary {
  const totalJudges = positions.length || 3;

  if (!match) {
    return {
      form1Score: null,
      form2Score: null,
      finalScore: null,
      form1SubmittedCount: 0,
      form2SubmittedCount: 0,
      activeSubmittedCount: 0,
      isMainScoreReady: false,
      mainScoreDisplay: '0.00',
      mainScoreCaption: '',
    };
  }

  if (isSpeedKick) {
    const skScores = match.scores?.speed_kick_scores || {};
    const submittedCount = positions.filter((pos) => Boolean(skScores[pos])).length;
    const allSubmitted = submittedCount === totalJudges;
    if (!allSubmitted) {
      return {
        form1Score: null,
        form2Score: null,
        finalScore: null,
        form1SubmittedCount: submittedCount,
        form2SubmittedCount: 0,
        activeSubmittedCount: submittedCount,
        isMainScoreReady: false,
        mainScoreDisplay: '0.00',
        mainScoreCaption: '',
      };
    }
    const sumPts = positions.reduce((acc, pos) => acc + (skScores[pos]?.total_points || 0), 0);
    const exactAvgPts = roundTo2(sumPts / totalJudges);
    return {
      form1Score: exactAvgPts,
      form2Score: null,
      finalScore: exactAvgPts,
      form1SubmittedCount: submittedCount,
      form2SubmittedCount: 0,
      activeSubmittedCount: submittedCount,
      isMainScoreReady: true,
      mainScoreDisplay: exactAvgPts.toFixed(2),
      mainScoreCaption: `NILAI AKHIR SPEED KICKING (RATA-RATA ${totalJudges} JURI)`,
    };
  }

  const form1Result = calculateFormScore(match.scores?.form1_scores || {}, settings, positions);
  const form2Result = calculateFormScore(match.scores?.form2_scores || {}, settings, positions);
  const form1SubmittedCount = positions.filter((pos) => Boolean(form1Result.details[pos])).length;
  const form2SubmittedCount = positions.filter((pos) => Boolean(form2Result.details[pos])).length;
  const form1AllSubmitted = form1SubmittedCount === totalJudges;
  const form2AllSubmitted = form2SubmittedCount === totalJudges;

  const form1Score = form1AllSubmitted ? form1Result.averageScore : null;
  const form2Score = form2AllSubmitted ? form2Result.averageScore : null;

  const activeResult = activeForm === 2 ? form2Result : form1Result;
  const activeSubmittedCount = activeForm === 2 ? form2SubmittedCount : form1SubmittedCount;
  const activeAllSubmitted = activeForm === 2 ? form2AllSubmitted : form1AllSubmitted;

  const finalScore = isTwoForms
    ? form1Score !== null && form2Score !== null
      ? roundTo3((form1Score + form2Score) / 2)
      : null
    : form1Score;

  if (!activeAllSubmitted) {
    return {
      form1Score,
      form2Score,
      finalScore,
      form1SubmittedCount,
      form2SubmittedCount,
      activeSubmittedCount,
      isMainScoreReady: false,
      mainScoreDisplay: '0.00',
      mainScoreCaption: '',
    };
  }

  if (isTwoForms && activeForm === 2 && finalScore !== null) {
    return {
      form1Score,
      form2Score,
      finalScore,
      form1SubmittedCount,
      form2SubmittedCount,
      activeSubmittedCount,
      isMainScoreReady: true,
      mainScoreDisplay: finalScore.toFixed(2),
      mainScoreCaption: 'NILAI AKHIR (RATA-RATA GERAKAN 1 & GERAKAN 2)',
    };
  }

  const gamjeomNote =
    activeResult.gamjeomAvg > 0 ? `  •  GAMJEOM -${activeResult.gamjeomAvg.toFixed(2)}` : '';

  return {
    form1Score,
    form2Score,
    finalScore,
    form1SubmittedCount,
    form2SubmittedCount,
    activeSubmittedCount,
    isMainScoreReady: true,
    mainScoreDisplay: activeResult.averageScore.toFixed(2),
    mainScoreCaption: isTwoForms
      ? `SKOR GERAKAN ${activeForm} (RATA-RATA ${totalJudges} JURI)${gamjeomNote}`
      : `NILAI AKHIR (RATA-RATA ${totalJudges} JURI)${gamjeomNote}`,
  };
}

/**
 * Normalize a single judge's Poomsae ScoreDetail so accuracy, presentation_total,
 * gamjeom_penalty, and total_score are always 100% mathematically consistent.
 */
export function normalizeJudgeScoreDetail(
  detail: ScoreDetail,
  settings?: TournamentSettings
): ScoreDetail {
  const isFreestyle = Boolean(detail.is_freestyle);
  const accuracyBase = isFreestyle ? 6.0 : (settings?.accuracy_base ?? 4.0);
  const presentationMax = isFreestyle ? 4.0 : (settings?.presentation_max ?? 6.0);
  const gamjeomUnit = settings?.gamjeom_penalty ?? 0.3;

  let rawAccuracy = Number(detail.accuracy);
  if (isFreestyle && detail.freestyle_technical) {
    const ft = detail.freestyle_technical;
    rawAccuracy =
      (ft.jump_side_kick || 0) +
      (ft.multiple_jump_kick || 0) +
      (ft.spin_kick_gradient || 0) +
      (ft.kyeorugi_kicks || 0) +
      (ft.acrobatic_actions || 0) +
      (ft.basic_movements || 0);
  }
  const accuracy = Number.isFinite(rawAccuracy)
    ? Math.max(0, Math.min(accuracyBase, roundTo2(rawAccuracy)))
    : 0;

  let rawPresentation = Number(detail.presentation_total);
  if (isFreestyle && detail.freestyle_presentation) {
    const fp = detail.freestyle_presentation;
    rawPresentation =
      (fp.creativity || 0) +
      (fp.harmony || 0) +
      (fp.expression_energy || 0) +
      (fp.music_choreography || 0);
  } else {
    const hasComponents =
      typeof detail.speed_power === 'number' &&
      Number.isFinite(detail.speed_power) &&
      typeof detail.rhythm_tempo === 'number' &&
      Number.isFinite(detail.rhythm_tempo) &&
      typeof detail.expression_energy === 'number' &&
      Number.isFinite(detail.expression_energy);
    if (hasComponents) {
      rawPresentation = detail.speed_power + detail.rhythm_tempo + detail.expression_energy;
    }
  }
  const presentationTotal = Number.isFinite(rawPresentation)
    ? Math.max(0, Math.min(presentationMax, roundTo2(rawPresentation)))
    : 0;

  const gamjeomCount =
    typeof detail.gamjeom_count === 'number' && Number.isFinite(detail.gamjeom_count)
      ? Math.max(0, Math.round(detail.gamjeom_count))
      : 0;
  const rawGamjeomPenalty =
    typeof detail.gamjeom_count === 'number' && Number.isFinite(detail.gamjeom_count)
      ? gamjeomCount * gamjeomUnit
      : Number(detail.gamjeom_penalty) || 0;
  const gamjeomPenalty = Math.max(0, roundTo2(rawGamjeomPenalty));

  const totalScore = Math.max(
    0,
    Math.min(10, roundTo3(accuracy + presentationTotal - gamjeomPenalty))
  );

  return {
    ...detail,
    accuracy,
    presentation_total: presentationTotal,
    gamjeom_count: gamjeomCount,
    gamjeom_penalty: gamjeomPenalty,
    total_score: totalScore,
  };
}

/**
 * Calculate final score for a single form from multiple judges.
 * - Optional `allowedPositions` restricts the calculation to specific judge slots (e.g. ['J1', 'J2', 'J3'] on Media).
 * - If 5+ judges and cutoff_high_low === true: drops the highest and lowest scores and averages the middle 3.
 * - Otherwise (e.g. 3 judges): calculates the exact arithmetic mean of all counted judges.
 */
export function calculateFormScore(
  judgeScores: Record<string, ScoreDetail>,
  settings: TournamentSettings,
  allowedPositions?: readonly string[]
): {
  averageScore: number;
  exactAverageScore: number;
  rawAverageScore: number;
  exactRawAverageScore: number;
  submittedCount: number;
  accuracyAvg: number;
  presentationAvg: number;
  gamjeomTotal: number;
  gamjeomAvg: number;
  details: Record<string, ScoreDetail & { is_highest?: boolean; is_lowest?: boolean; is_counted?: boolean }>;
} {
  const allowedSet = allowedPositions
    ? new Set(allowedPositions.map((p) => p.toUpperCase()))
    : null;

  const scoreEntries = Object.entries(judgeScores).filter(([key, s]) => {
    if (!s || typeof s.total_score !== 'number') return false;
    if (allowedSet && !allowedSet.has(key.toUpperCase())) return false;
    return true;
  });

  if (scoreEntries.length === 0) {
    return {
      averageScore: 0,
      exactAverageScore: 0,
      rawAverageScore: 0,
      exactRawAverageScore: 0,
      submittedCount: 0,
      accuracyAvg: 0,
      presentationAvg: 0,
      gamjeomTotal: 0,
      gamjeomAvg: 0,
      details: {},
    };
  }

  const scoresWithKeys = scoreEntries.map(([key, s]) => {
    const normalized = normalizeJudgeScoreDetail(s, settings);
    return {
      key,
      ...normalized,
      is_highest: false,
      is_lowest: false,
      is_counted: true,
    };
  });

  // If 5 or more judges and cut-off high-low is enabled
  if (scoresWithKeys.length >= 5 && settings.cutoff_high_low) {
    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 1; i < scoresWithKeys.length; i++) {
      if (scoresWithKeys[i].total_score < scoresWithKeys[minIdx].total_score) {
        minIdx = i;
      }
      if (scoresWithKeys[i].total_score > scoresWithKeys[maxIdx].total_score) {
        maxIdx = i;
      }
    }

    // Edge case: if all judges give identical scores, minIdx and maxIdx point to the same index
    // Force them to be two distinct indices so exactly 2 scores are dropped and 3 are counted!
    if (minIdx === maxIdx && scoresWithKeys.length >= 2) {
      minIdx = 0;
      maxIdx = 1;
    }

    scoresWithKeys[minIdx].is_lowest = true;
    scoresWithKeys[minIdx].is_counted = false;
    scoresWithKeys[maxIdx].is_highest = true;
    scoresWithKeys[maxIdx].is_counted = false;
  }

  const counted = scoresWithKeys.filter((s) => s.is_counted);
  const sumTotal = counted.reduce((acc, s) => acc + s.total_score, 0);
  const sumRawTotal = scoresWithKeys.reduce((acc, s) => acc + s.total_score, 0);
  const sumAccuracy = counted.reduce((acc, s) => acc + s.accuracy, 0);
  const sumPresentation = counted.reduce((acc, s) => acc + s.presentation_total, 0);
  const sumCountedGamjeom = counted.reduce((acc, s) => acc + (s.gamjeom_penalty || 0), 0);
  const sumGamjeom = scoresWithKeys.reduce((acc, s) => acc + (s.gamjeom_penalty || 0), 0);

  const exactAverageScore = counted.length > 0 ? sumTotal / counted.length : 0;
  const exactRawAverageScore = scoresWithKeys.length > 0 ? sumRawTotal / scoresWithKeys.length : 0;
  const averageScore = counted.length > 0 ? roundTo3(exactAverageScore) : 0;
  const rawAverageScore = scoresWithKeys.length > 0 ? roundTo3(exactRawAverageScore) : 0;
  const accuracyAvg = counted.length > 0 ? roundTo3(sumAccuracy / counted.length) : 0;
  const presentationAvg = counted.length > 0 ? roundTo3(sumPresentation / counted.length) : 0;
  const gamjeomAvg = counted.length > 0 ? roundTo3(sumCountedGamjeom / counted.length) : 0;

  const resultDetails: Record<string, ScoreDetail & { is_highest?: boolean; is_lowest?: boolean; is_counted?: boolean }> = {};
  for (const s of scoresWithKeys) {
    resultDetails[s.key] = s;
  }

  return {
    averageScore,
    exactAverageScore,
    rawAverageScore,
    exactRawAverageScore,
    submittedCount: scoresWithKeys.length,
    accuracyAvg,
    presentationAvg,
    gamjeomTotal: roundTo2(sumGamjeom),
    gamjeomAvg,
    details: resultDetails,
  };
}

/**
 * Calculate final combined score for a match (supporting 1 or 2 forms) without double-rounding.
 * Returns null for any form that has no submitted judge scores yet.
 */
export function calculateMatchFinalScore(
  match: Match,
  settings: TournamentSettings,
  allowedPositions?: readonly string[]
): {
  finalScore: number | null;
  exactFinalScore: number | null;
  form1Score: number | null;
  form2Score: number | null;
  allJudgesAverage: number | null;
} {
  const isSpeed = match.category_type === 'speed_kick';
  if (isSpeed) {
    const skMap = match.scores?.speed_kick_scores || {};
    const allowedSet = allowedPositions
      ? new Set(allowedPositions.map((p) => p.toUpperCase()))
      : null;
    const entries = Object.entries(skMap).filter(([k, s]) => {
      if (!s || typeof s.total_points !== 'number') return false;
      if (allowedSet && !allowedSet.has(k.toUpperCase())) return false;
      return true;
    });
    if (entries.length === 0) {
      const fallback = match.speed_kick_total_points ?? match.final_score ?? null;
      return {
        finalScore: fallback,
        exactFinalScore: fallback,
        form1Score: null,
        form2Score: null,
        allJudgesAverage: fallback,
      };
    }
    const sum = entries.reduce((acc, [, s]) => acc + (s.total_points || 0), 0);
    const avg = roundTo2(sum / entries.length);
    return {
      finalScore: avg,
      exactFinalScore: avg,
      form1Score: null,
      form2Score: null,
      allJudgesAverage: avg,
    };
  }

  const form1Result = calculateFormScore(match.scores?.form1_scores || {}, settings, allowedPositions);
  const form2Result = calculateFormScore(match.scores?.form2_scores || {}, settings, allowedPositions);

  const hasForm1 = form1Result.submittedCount > 0;
  const hasForm2 = form2Result.submittedCount > 0;

  const form1Score = hasForm1 ? form1Result.averageScore : null;
  const form2Score = hasForm2 ? form2Result.averageScore : null;

  let exactFinalScore: number | null = null;
  let finalScore: number | null = null;
  if (hasForm1 && hasForm2) {
    exactFinalScore = (form1Result.exactAverageScore + form2Result.exactAverageScore) / 2;
    finalScore = roundTo3(exactFinalScore);
  } else if (hasForm1) {
    exactFinalScore = form1Result.exactAverageScore;
    finalScore = form1Score;
  } else if (hasForm2) {
    exactFinalScore = form2Result.exactAverageScore;
    finalScore = form2Score;
  }

  let allJudgesAverage: number | null = null;
  if (hasForm1 && hasForm2) {
    allJudgesAverage = roundTo3((form1Result.exactRawAverageScore + form2Result.exactRawAverageScore) / 2);
  } else if (hasForm1) {
    allJudgesAverage = form1Result.rawAverageScore;
  } else if (hasForm2) {
    allJudgesAverage = form2Result.rawAverageScore;
  }

  return {
    finalScore,
    exactFinalScore,
    form1Score,
    form2Score,
    allJudgesAverage,
  };
}

export interface JudgeScoreSummaryItem {
  position: string;
  judgeName: string | null;
  form1Score: number | null;
  form2Score: number | null;
  speedKickPoints: number | null;
  combinedScore: number | null;
  hasScore: boolean;
}

export interface MatchJudgeBreakdown {
  isSpeedKick: boolean;
  positions: string[];
  perJudge: JudgeScoreSummaryItem[];
  submittedJudgeCount: number;
  form1Average: number | null;
  form2Average: number | null;
  overallAverage: number | null;
}

/**
 * Extract normalized per-judge scores and total average from all judges for any match
 * (used consistently across Operator, Admin Rekap, Modal Rekap, Media Klasemen, CSV, and PDF).
 */
export function getMatchJudgeScoreBreakdown(
  match: Match,
  settings?: TournamentSettings,
  allowedPositions?: readonly string[]
): MatchJudgeBreakdown {
  const isSpeedKick = match.category_type === 'speed_kick';
  const f1Map = match.scores?.form1_scores || {};
  const f2Map = match.scores?.form2_scores || {};
  const skMap = match.scores?.speed_kick_scores || {};

  let positions: string[];
  if (allowedPositions && allowedPositions.length > 0) {
    positions = [...allowedPositions];
  } else {
    const configuredCount = settings?.judges_per_session === 5 ? 5 : 3;
    const allKeys = isSpeedKick
      ? Object.keys(skMap)
      : Array.from(new Set([...Object.keys(f1Map), ...Object.keys(f2Map)]));
    const maxSubmittedIdx = allKeys.reduce((max, pos) => {
      const num = parseInt(pos.replace(/^J/i, ''), 10);
      return Number.isFinite(num) ? Math.max(max, num) : max;
    }, 0);
    const judgeSlotsCount = Math.max(configuredCount, maxSubmittedIdx > 3 ? 5 : maxSubmittedIdx);
    positions = Array.from({ length: judgeSlotsCount }, (_, i) => `J${i + 1}`);
  }

  const effectiveSettings: TournamentSettings = settings || ({
    judges_per_session: positions.length >= 5 ? 5 : 3,
    cutoff_high_low: true,
    accuracy_base: 4.0,
    presentation_max: 6.0,
    gamjeom_penalty: 0.3,
  } as TournamentSettings);

  const form1Calc = !isSpeedKick ? calculateFormScore(f1Map, effectiveSettings, positions) : null;
  const form2Calc = !isSpeedKick ? calculateFormScore(f2Map, effectiveSettings, positions) : null;

  const perJudge: JudgeScoreSummaryItem[] = positions.map((pos) => {
    if (isSpeedKick) {
      const sk = skMap[pos];
      const pts = sk && typeof sk.total_points === 'number' ? roundTo2(sk.total_points) : null;
      return {
        position: pos,
        judgeName: sk?.judge_name || null,
        form1Score: null,
        form2Score: null,
        speedKickPoints: pts,
        combinedScore: pts,
        hasScore: pts !== null,
      };
    }

    const s1 = form1Calc?.details[pos];
    const s2 = form2Calc?.details[pos];
    const f1Val = s1 && typeof s1.total_score === 'number' ? s1.total_score : null;
    const f2Val = s2 && typeof s2.total_score === 'number' ? s2.total_score : null;
    let combined: number | null = null;
    if (f1Val !== null && f2Val !== null) {
      combined = roundTo3((f1Val + f2Val) / 2);
    } else if (f1Val !== null) {
      combined = f1Val;
    } else if (f2Val !== null) {
      combined = f2Val;
    }

    return {
      position: pos,
      judgeName: s1?.judge_name || s2?.judge_name || null,
      form1Score: f1Val,
      form2Score: f2Val,
      speedKickPoints: null,
      combinedScore: combined,
      hasScore: combined !== null,
    };
  });

  const submittedJudges = perJudge.filter((j) => j.hasScore);

  if (isSpeedKick) {
    const computedAvg =
      submittedJudges.length > 0
        ? roundTo2(
            submittedJudges.reduce((acc, j) => acc + (j.speedKickPoints ?? 0), 0) /
              submittedJudges.length
          )
        : match.speed_kick_total_points ?? match.final_score ?? null;

    return {
      isSpeedKick: true,
      positions,
      perJudge,
      submittedJudgeCount: submittedJudges.length,
      form1Average: null,
      form2Average: null,
      overallAverage: computedAvg,
    };
  }

  const matchCalc = calculateMatchFinalScore(match, effectiveSettings, positions);
  const hasAnyLiveScore = (form1Calc?.submittedCount ?? 0) > 0 || (form2Calc?.submittedCount ?? 0) > 0;

  const form1Average = hasAnyLiveScore
    ? matchCalc.form1Score
    : match.form1_final_score ?? null;
  const form2Average = hasAnyLiveScore
    ? matchCalc.form2Score
    : match.form2_final_score ?? null;
  const overallAverage = hasAnyLiveScore
    ? matchCalc.finalScore
    : match.final_score ?? null;

  return {
    isSpeedKick: false,
    positions,
    perJudge,
    submittedJudgeCount: submittedJudges.length,
    form1Average,
    form2Average,
    overallAverage,
  };
}

/**
 * World Taekwondo Tie-Breaker Logic:
 * When two or more athletes have the same final score:
 * 1. Highest Presentation average score (Total Presentasi lebih tinggi)
 * 2. Highest Accuracy average score (Total Akurasi lebih tinggi)
 * 3. Lowest Gamjeom count (Pelanggaran lebih sedikit)
 */
export function compareMatchesWithTieBreaker(a: Match, b: Match, settings: TournamentSettings): number {
  const scoreA = a.final_score ?? 0;
  const scoreB = b.final_score ?? 0;

  if (scoreB !== scoreA) {
    return scoreB - scoreA;
  }

  // Tie-breaker 1: Total Presentation
  const form1A = calculateFormScore(a.scores?.form1_scores || {}, settings);
  const form2A = calculateFormScore(a.scores?.form2_scores || {}, settings);
  const denomA = form1A.submittedCount > 0 && form2A.submittedCount > 0 ? 2 : 1;
  const presA = (form1A.presentationAvg + form2A.presentationAvg) / denomA;

  const form1B = calculateFormScore(b.scores?.form1_scores || {}, settings);
  const form2B = calculateFormScore(b.scores?.form2_scores || {}, settings);
  const denomB = form1B.submittedCount > 0 && form2B.submittedCount > 0 ? 2 : 1;
  const presB = (form1B.presentationAvg + form2B.presentationAvg) / denomB;

  if (Math.abs(presB - presA) > 0.0001) {
    return presB - presA;
  }

  // Tie-breaker 2: Total Accuracy
  const accA = (form1A.accuracyAvg + form2A.accuracyAvg) / denomA;
  const accB = (form1B.accuracyAvg + form2B.accuracyAvg) / denomB;
  if (Math.abs(accB - accA) > 0.0001) {
    return accB - accA;
  }

  // Tie-breaker 3: Gamjeom Penalty (less deduction is better)
  const gamjeomA = form1A.gamjeomTotal + form2A.gamjeomTotal;
  const gamjeomB = form1B.gamjeomTotal + form2B.gamjeomTotal;
  return gamjeomA - gamjeomB;
}

/**
 * Cut-off Logic:
 * - If athlete count <= 8: Directly enter Final round.
 * - If athlete count > 8: Preliminary (penyisihan) round -> Top 8 advance to Final.
 * - Final start order: Inverted ranking based on preliminary scores (lowest score plays first, highest score plays last).
 */
export function processCutoffAndGenerateFinals(
  preliminaryMatches: Match[],
  settings: TournamentSettings,
  startingMatchNumber: number = 100
): {
  advancedMatches: Match[];
  rankings: { rank: number; match: Match; score: number; tieBroken: boolean }[];
  isDirectFinal: boolean;
} {
  // Check if direct final (total participants <= 8)
  const isDirectFinal = preliminaryMatches.length <= 8;

  // Filter completed matches
  const completedMatches = [...preliminaryMatches].filter(m => m.status === 'selesai' && (m.final_score ?? 0) > 0);
  
  // Sort with WT Tie-Breaker
  completedMatches.sort((a, b) => compareMatchesWithTieBreaker(a, b, settings));

  const rankings = completedMatches.map((match, idx) => {
    const isTiedWithPrevious = idx > 0 && match.final_score === completedMatches[idx - 1].final_score;
    return {
      rank: idx + 1,
      match,
      score: match.final_score || 0,
      tieBroken: isTiedWithPrevious,
    };
  });

  // Top 8 advance (or all if direct final)
  const top8 = rankings.slice(0, 8);

  // Inverted order for Final: lowest score (Rank 8) plays first, highest (Rank 1) plays last
  const finalOrder = [...top8].reverse();

  const advancedMatches: Match[] = finalOrder.map((item, idx) => {
    const requiredForms = getRequiredFormsCount(item.match);
    const resolvedPoomsae = resolveAthletePoomsaeNames(
      {
        category_type: item.match.category_type,
        category_name: item.match.category_name,
        level: item.match.level,
        poomsae_1: item.match.athlete?.poomsae_1 || item.match.poomsae_1,
        poomsae_2: item.match.athlete?.poomsae_2 || item.match.poomsae_2,
      },
      requiredForms
    );
    return {
      id: `final-${item.match.id}-${Date.now()}-${idx}`,
      match_number: startingMatchNumber + idx + 1,
      arena_code: item.match.arena_code,
      athlete_id: item.match.athlete_id,
      athlete: item.match.athlete,
      category_name: item.match.category_name,
      category_type: item.match.category_type,
      level: item.match.level,
      participation_type: item.match.participation_type,
      round: 'final',
      forms_count: requiredForms,
      poomsae_1: resolvedPoomsae.poomsae_1,
      poomsae_2: resolvedPoomsae.poomsae_2,
      active_form: 1,
      status: 'menunggu',
      is_current: false,
      operator_notes: `Lolos Final (Seed Rank #${item.rank} Penyisihan dgn skor ${item.score.toFixed(2)})`,
      final_score: null,
      scores: { form1_scores: {}, form2_scores: {} },
      started_at: null,
      completed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  });

  return {
    advancedMatches,
    rankings,
    isDirectFinal,
  };
}

export type PoomsaeStyle = 'Recognized' | 'Freestyle';
export type PoomsaeTypeLabel =
  | 'Recognized Individu'
  | 'Recognized Pair'
  | 'Freestyle Individu'
  | 'Freestyle Pair';

export interface PrestasiBracketClass {
  key: string;
  drawId: string;
  className: string;
  ageGroup: string;
  gender: 'Putra' | 'Putri' | 'Campuran';
  poomsaeStyle: PoomsaeStyle;
  participationType: 'individu' | 'pair';
  poomsaeType: PoomsaeTypeLabel;
  athletes: Athlete[];
  initialRound: 'penyisihan' | 'final';
  isDirectFinal: boolean;
  isDrawn: boolean;
  drawnAt: string | null;
  drawCount: number;
  drawnBy: string | null;
  hasUndrawnAthletes: boolean;
}

const AGE_GROUP_ORDER: Record<string, number> = {
  'pra-cadet a': 1,
  'pracadet a': 1,
  'pra-cadet b': 2,
  'pracadet b': 2,
  'pra-cadet': 3,
  'pracadet': 3,
  'cadet': 4,
  'junior': 5,
  'under 30': 6,
  'u-30': 6,
  'senior': 7,
  'senior u-30': 7,
  'senior u-40': 8,
  'under 40': 8,
  'u-40': 8,
  'senior u-50': 9,
  'under 50': 9,
  'u-50': 9,
  'over 30': 10,
  'o-30': 10,
  'senior u-60': 11,
  'senior u-65': 12,
  'master': 13,
};

function getAgeGroupRank(ageGroup: string): number {
  const normalized = ageGroup.trim().toLowerCase().replace(/\s+/g, ' ');
  if (AGE_GROUP_ORDER[normalized] !== undefined) {
    return AGE_GROUP_ORDER[normalized];
  }
  if (normalized.includes('pra') && normalized.includes('a')) return 1;
  if (normalized.includes('pra') && normalized.includes('b')) return 2;
  if (normalized.includes('pra')) return 3;
  if (normalized.includes('cadet')) return 4;
  if (normalized.includes('junior')) return 5;
  if (normalized.includes('under 30') || normalized.includes('u-30') || normalized.includes('u30')) return 6;
  if (normalized.includes('u-40') || normalized.includes('u40') || normalized.includes('under 40')) return 8;
  if (normalized.includes('u-50') || normalized.includes('u50') || normalized.includes('under 50')) return 9;
  if (normalized.includes('over 30') || normalized.includes('o-30')) return 10;
  if (normalized.includes('senior')) return 7;
  if (normalized.includes('master')) return 13;
  return 99;
}

const GENDER_ORDER: Record<string, number> = {
  Putra: 1,
  Putri: 2,
  Campuran: 3,
};

export function getPoomsaeStyle(categoryName?: string | null): PoomsaeStyle {
  return (categoryName || '').toLowerCase().includes('freestyle') ? 'Freestyle' : 'Recognized';
}

export function isFreestyleMatch(match?: Match, athlete?: Athlete): boolean {
  const hasFreestyleScore =
    Boolean(Object.values(match?.scores?.form1_scores || {}).some((s) => s?.is_freestyle)) ||
    Boolean(Object.values(match?.scores?.form2_scores || {}).some((s) => s?.is_freestyle));

  if (hasFreestyleScore) return true;

  const textHints = [
    match?.category_name,
    match?.group_name,
    match?.poomsae_1,
    match?.poomsae_2,
    athlete?.category_name,
    match?.athlete?.category_name,
    athlete?.poomsae_1,
    athlete?.poomsae_2,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return textHints.includes('freestyle');
}

export function getPoomsaeTypeLabel(
  participationType: 'individu' | 'pair',
  categoryName?: string | null
): PoomsaeTypeLabel {
  const style = getPoomsaeStyle(categoryName);
  const format = participationType === 'pair' ? 'Pair' : 'Individu';
  return `${style} ${format}` as PoomsaeTypeLabel;
}

/**
 * Generates a deterministic Firestore-safe document ID for a Prestasi Gender & Age Group class.
 */
export function buildPrestasiDrawId(gender: string, ageGroup: string): string {
  const gSlug = gender.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'putra';
  const aSlug = ageGroup.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'senior';
  return `prestasi-${gSlug}-${aSlug}`.slice(0, 120);
}

/**
 * Fair Fisher-Yates random drawing for a Prestasi class.
 * Returns athletes in their newly drawn Urutan Tampil (#1, #2, #3, ...).
 * When re-drawing a class with >= 2 athletes, avoids returning the exact previous sequence when possible.
 */
export function runPrestasiClassDrawing(
  athletes: Athlete[],
  previousOrderIds?: string[]
): Athlete[] {
  if (athletes.length <= 1) return [...athletes];

  const getRandomInt = (maxExclusive: number): number => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  };

  const shuffleOnce = (items: Athlete[]): Athlete[] => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = getRandomInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const prevKey =
    previousOrderIds && previousOrderIds.length === athletes.length
      ? previousOrderIds.join('|')
      : null;

  let candidate = shuffleOnce(athletes);
  if (prevKey) {
    let attempts = 0;
    while (attempts < 6 && candidate.map((a) => a.id).join('|') === prevKey) {
      candidate = shuffleOnce(athletes);
      attempts++;
    }
  }
  return candidate;
}

/**
 * Prestasi Poomsae Grouping Logic:
 * Groups Prestasi Poomsae athletes by:
 *   1. Jenis Kelamin / Gender (Putra, Putri, Campuran)
 *   2. Kelompok Umur (age_group)
 * Applies saved Drawing order (Urutan Tampil) when available; otherwise sorts A-Z.
 * Applies WT rule per class: <= 8 athletes -> direct Final; > 8 athletes -> Penyisihan -> Top 8 Final.
 */
export function groupPrestasiAthletes(
  athletes: Athlete[],
  drawings?: Record<string, BracketDrawing>
): PrestasiBracketClass[] {
  const eligible = athletes.filter(
    (a) =>
      a.level === 'prestasi' &&
      a.category_type !== 'speed_kick' &&
      a.verification_status !== 'ditolak'
  );

  const map = new Map<string, PrestasiBracketClass>();

  for (const ath of eligible) {
    const ageGroup = (ath.age_group || 'Senior').trim();
    const gender: 'Putra' | 'Putri' | 'Campuran' =
      ath.gender === 'Putri' ? 'Putri' : ath.gender === 'Campuran' ? 'Campuran' : 'Putra';
    const poomsaeStyle = getPoomsaeStyle(ath.category_name);
    const participationType: 'individu' | 'pair' =
      ath.participation_type === 'pair' ? 'pair' : 'individu';
    const poomsaeType = getPoomsaeTypeLabel(participationType, ath.category_name);

    const key = `${gender}|${ageGroup.toLowerCase()}`;
    const drawId = buildPrestasiDrawId(gender, ageGroup);
    const existing = map.get(key);
    if (existing) {
      existing.athletes.push(ath);
    } else {
      map.set(key, {
        key,
        drawId,
        className: `${gender} • ${ageGroup}`,
        ageGroup,
        gender,
        poomsaeStyle,
        participationType,
        poomsaeType,
        athletes: [ath],
        initialRound: 'final',
        isDirectFinal: true,
        isDrawn: false,
        drawnAt: null,
        drawCount: 0,
        drawnBy: null,
        hasUndrawnAthletes: false,
      });
    }
  }

  const classes = Array.from(map.values()).map((cls) => {
    const isDirectFinal = cls.athletes.length <= 8;
    const savedDraw = drawings?.[cls.drawId];
    let orderedAthletes: Athlete[];
    let isDrawn = false;
    let drawnAt: string | null = null;
    let drawCount = 0;
    let drawnBy: string | null = null;
    let hasUndrawnAthletes = false;

    if (savedDraw && Array.isArray(savedDraw.ordered_athlete_ids) && savedDraw.ordered_athlete_ids.length > 0) {
      const byId = new Map(cls.athletes.map((a) => [a.id, a]));
      const drawnList: Athlete[] = [];
      const seen = new Set<string>();
      for (const id of savedDraw.ordered_athlete_ids) {
        const found = byId.get(id);
        if (found && !seen.has(id)) {
          drawnList.push(found);
          seen.add(id);
        }
      }
      const remaining = cls.athletes
        .filter((a) => !seen.has(a.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));

      if (drawnList.length > 0) {
        orderedAthletes = [...drawnList, ...remaining];
        isDrawn = true;
        drawnAt = savedDraw.drawn_at || null;
        drawCount = savedDraw.draw_count || 1;
        drawnBy = savedDraw.drawn_by || null;
        hasUndrawnAthletes = remaining.length > 0;
      } else {
        orderedAthletes = [...cls.athletes].sort((a, b) =>
          a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
        );
      }
    } else {
      orderedAthletes = [...cls.athletes].sort((a, b) =>
        a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
      );
    }

    return {
      ...cls,
      athletes: orderedAthletes,
      isDirectFinal,
      initialRound: isDirectFinal ? ('final' as const) : ('penyisihan' as const),
      isDrawn,
      drawnAt,
      drawCount,
      drawnBy,
      hasUndrawnAthletes,
    };
  });

  classes.sort((a, b) => {
    const genderDiff = (GENDER_ORDER[a.gender] ?? 99) - (GENDER_ORDER[b.gender] ?? 99);
    if (genderDiff !== 0) return genderDiff;

    const ageDiff = getAgeGroupRank(a.ageGroup) - getAgeGroupRank(b.ageGroup);
    if (ageDiff !== 0) return ageDiff;

    return a.ageGroup.localeCompare(b.ageGroup, 'id', { sensitivity: 'base' });
  });

  return classes;
}

/**
 * Runs WT Top-8 Cut-Off independently per Prestasi class (Gender + Age Group)
 * so athletes from different genders or age groups are never mixed in Finals.
 */
export function processCutoffByPrestasiClass(
  arenaMatches: Match[],
  settings: TournamentSettings,
  startingMatchNumber: number = 300
): {
  advancedMatches: Match[];
  processedClasses: string[];
} {
  const prelimMatches = arenaMatches.filter(
    (m) =>
      m.category_type !== 'speed_kick' &&
      m.level === 'prestasi' &&
      m.round === 'penyisihan' &&
      m.status === 'selesai' &&
      (m.final_score ?? 0) > 0
  );

  // Fallback: if no matches explicitly marked 'penyisihan', check completed prestasi matches
  const sourceMatches =
    prelimMatches.length > 0
      ? prelimMatches
      : arenaMatches.filter(
          (m) =>
            m.category_type !== 'speed_kick' &&
            m.level === 'prestasi' &&
            m.status === 'selesai' &&
            (m.final_score ?? 0) > 0
        );

  const grouped = new Map<string, { label: string; matches: Match[] }>();
  for (const m of sourceMatches) {
    const ageGroup = (m.athlete?.age_group || 'Senior').trim();
    const gender = m.athlete?.gender || 'Putra';
    const label = `${gender} • ${ageGroup}`;
    const key = label.toLowerCase();
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.matches.push(m);
    } else {
      grouped.set(key, { label, matches: [m] });
    }
  }

  const advancedMatches: Match[] = [];
  const processedClasses: string[] = [];
  let nextMatchNum = startingMatchNumber;

  for (const { label, matches: classMatches } of grouped.values()) {
    const result = processCutoffAndGenerateFinals(classMatches, settings, nextMatchNum);
    if (result.advancedMatches.length > 0) {
      result.advancedMatches.forEach((fm) => {
        advancedMatches.push({
          ...fm,
          group_name: label.slice(0, 120),
        });
      });
      nextMatchNum += result.advancedMatches.length;
      processedClasses.push(label);
    }
  }

  return { advancedMatches, processedClasses };
}

/**
 * Pemula / Festival Grouping Logic:
 * Divides pemula athletes into groups of 3 (or 4 if remainder).
 * In each group:
 *   Rank 1: Emas (Gold)
 *   Rank 2: Perak (Silver)
 *   Rank 3: Perunggu (Bronze)
 * All participants receive a medal!
 */
export function groupPemulaAthletes(athletes: Athlete[]): {
  groupName: string;
  athletes: Athlete[];
}[] {
  const groups: { groupName: string; athletes: Athlete[] }[] = [];
  const chunkSize = 3;

  for (let i = 0; i < athletes.length; i += chunkSize) {
    const groupAthletes = athletes.slice(i, i + chunkSize);
    if (groupAthletes.length === 1 && groups.length > 0) {
      groups[groups.length - 1].athletes.push(...groupAthletes);
    } else {
      const groupLetter = String.fromCharCode(65 + groups.length);
      groups.push({
        groupName: `Grup ${groupLetter} (Festival Pemula)`,
        athletes: groupAthletes,
      });
    }
  }

  return groups;
}

export interface PemulaPoolGroup {
  poolIndex: number;
  poolCode: string;
  groupName: string;
  athletes: Athlete[];
}

export interface PemulaBracketClass {
  key: string;
  drawId: string;
  className: string;
  ageGroup: string;
  gender: 'Putra' | 'Putri' | 'Campuran';
  poomsaeStyle: PoomsaeStyle;
  participationType: 'individu' | 'pair';
  poomsaeType: PoomsaeTypeLabel;
  athletes: Athlete[];
  pools: PemulaPoolGroup[];
  isDrawn: boolean;
  drawnAt: string | null;
  drawCount: number;
  drawnBy: string | null;
  hasUndrawnAthletes: boolean;
  isManualPlot: boolean;
}

export function normalizePemulaPoolCode(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Pool A';
  if (/^[a-zA-Z]{1,2}$/.test(cleaned)) {
    return `Pool ${cleaned.toUpperCase()}`;
  }
  if (/^\d{1,3}$/.test(cleaned)) {
    return `Pool ${cleaned}`;
  }
  const poolLetterMatch = cleaned.match(/^(?:pool|grup|group|bagan)\s*[-_:]?\s*([a-zA-Z]{1,2}|\d{1,3})$/i);
  if (poolLetterMatch) {
    const token = poolLetterMatch[1];
    return `Pool ${/^\d+$/.test(token) ? token : token.toUpperCase()}`;
  }
  return cleaned.slice(0, 32);
}

function getPoolLetter(index: number): string {
  let n = index;
  let result = '';
  do {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return result;
}

/**
 * Generates a deterministic Firestore-safe document ID for a Pemula Gender & Age Group class.
 */
export function buildPemulaDrawId(gender: string, ageGroup: string): string {
  const gSlug = gender.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'putra';
  const aSlug = ageGroup.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pemula';
  return `pemula-${gSlug}-${aSlug}`.slice(0, 120);
}

/**
 * Pemula / Festival Poomsae Grouping Logic:
 * Groups Pemula/Festival Poomsae athletes by:
 *   1. Jenis Kelamin / Gender (Putra, Putri, Campuran)
 *   2. Kelompok Umur (age_group)
 * Applies saved Drawing order (Urutan Tampil) when available; otherwise sorts A-Z.
 * Divides each class into Pools of 3 (or 4) athletes so every participant wins a medal (Emas, Perak, Perunggu).
 */
export function groupPemulaByClass(
  athletes: Athlete[],
  drawings?: Record<string, BracketDrawing>,
  poolSize: 3 | 4 = 3
): PemulaBracketClass[] {
  const eligible = athletes.filter(
    (a) =>
      (a.level === 'pemula' || a.category_type === 'festival') &&
      a.category_type !== 'speed_kick' &&
      a.verification_status !== 'ditolak'
  );

  const map = new Map<string, Omit<PemulaBracketClass, 'pools'>>();

  for (const ath of eligible) {
    const ageGroup = (ath.age_group || 'Pra-Cadet').trim();
    const gender: 'Putra' | 'Putri' | 'Campuran' =
      ath.gender === 'Putri' ? 'Putri' : ath.gender === 'Campuran' ? 'Campuran' : 'Putra';
    const poomsaeStyle = getPoomsaeStyle(ath.category_name);
    const participationType: 'individu' | 'pair' =
      ath.participation_type === 'pair' ? 'pair' : 'individu';
    const poomsaeType = getPoomsaeTypeLabel(participationType, ath.category_name);

    const idBaganVal = (ath.idbagan || '').trim();
    const key = idBaganVal
      ? `pemula|idbagan|${idBaganVal.toLowerCase()}`
      : `pemula|${gender}|${ageGroup.toLowerCase()}`;
    const drawId = idBaganVal
      ? `pemula-idbagan-${idBaganVal.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`.slice(0, 120)
      : buildPemulaDrawId(gender, ageGroup);
    const className = idBaganVal
      ? `${idBaganVal} (${gender} • ${ageGroup})`
      : `${gender} • ${ageGroup}`;

    const existing = map.get(key);
    if (existing) {
      existing.athletes.push(ath);
    } else {
      map.set(key, {
        key,
        drawId,
        className,
        ageGroup,
        gender,
        poomsaeStyle,
        participationType,
        poomsaeType,
        athletes: [ath],
        isDrawn: false,
        drawnAt: null,
        drawCount: 0,
        drawnBy: null,
        hasUndrawnAthletes: false,
        isManualPlot: false,
      });
    }
  }

  const classes: PemulaBracketClass[] = Array.from(map.values()).map((cls) => {
    const savedDraw = drawings?.[cls.drawId];
    let orderedAthletes: Athlete[];
    let isDrawn = false;
    let drawnAt: string | null = null;
    let drawCount = 0;
    let drawnBy: string | null = null;
    let hasUndrawnAthletes = false;
    let isManualPlot = false;

    if (savedDraw && Array.isArray(savedDraw.ordered_athlete_ids) && savedDraw.ordered_athlete_ids.length > 0) {
      const byId = new Map(cls.athletes.map((a) => [a.id, a]));
      const drawnList: Athlete[] = [];
      const seen = new Set<string>();
      for (const id of savedDraw.ordered_athlete_ids) {
        const found = byId.get(id);
        if (found && !seen.has(id)) {
          drawnList.push(found);
          seen.add(id);
        }
      }
      const remaining = cls.athletes
        .filter((a) => !seen.has(a.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));

      if (drawnList.length > 0) {
        orderedAthletes = [...drawnList, ...remaining];
        isDrawn = true;
        drawnAt = savedDraw.drawn_at || null;
        drawCount = savedDraw.draw_count || 1;
        drawnBy = savedDraw.drawn_by || null;
        hasUndrawnAthletes = remaining.length > 0;
        isManualPlot = Boolean(
          savedDraw.is_manual_plot ||
            (savedDraw.pool_assignments && Object.keys(savedDraw.pool_assignments).length > 0)
        );
      } else {
        orderedAthletes = [...cls.athletes].sort((a, b) =>
          a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
        );
      }
    } else {
      orderedAthletes = [...cls.athletes].sort((a, b) =>
        a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
      );
    }

    const pools: PemulaPoolGroup[] = [];
    const rawPoolAssignments =
      savedDraw?.pool_assignments && typeof savedDraw.pool_assignments === 'object'
        ? savedDraw.pool_assignments
        : null;
    const assignedAthletes = rawPoolAssignments
      ? orderedAthletes.filter((a) => {
          const code = rawPoolAssignments[a.id];
          return typeof code === 'string' && code.trim().length > 0;
        })
      : [];

    if (rawPoolAssignments && assignedAthletes.length > 0) {
      const groupedByPoolCode = new Map<string, Athlete[]>();
      const unassignedAthletes: Athlete[] = [];
      for (const ath of orderedAthletes) {
        const rawCode = rawPoolAssignments[ath.id];
        if (typeof rawCode === 'string' && rawCode.trim().length > 0) {
          const code = normalizePemulaPoolCode(rawCode);
          const list = groupedByPoolCode.get(code) || [];
          list.push(ath);
          groupedByPoolCode.set(code, list);
        } else {
          unassignedAthletes.push(ath);
        }
      }

      const sortedPoolCodes = Array.from(groupedByPoolCode.keys()).sort((a, b) =>
        a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
      );

      for (const poolCode of sortedPoolCodes) {
        const idx = pools.length;
        const poolAthletes = groupedByPoolCode.get(poolCode) || [];
        if (poolAthletes.length === 0) continue;
        pools.push({
          poolIndex: idx,
          poolCode,
          groupName: `${poolCode} • ${cls.gender} ${cls.ageGroup} (Pemula)`.slice(0, 120),
          athletes: poolAthletes,
        });
      }

      if (unassignedAthletes.length > 0) {
        hasUndrawnAthletes = true;
        for (let i = 0; i < unassignedAthletes.length; i += poolSize) {
          const chunk = unassignedAthletes.slice(i, i + poolSize);
          if (chunk.length === 1 && pools.length > 0) {
            pools[pools.length - 1].athletes.push(...chunk);
          } else {
            const idx = pools.length;
            let poolCode = `Pool ${getPoolLetter(idx)}`;
            while (groupedByPoolCode.has(poolCode)) {
              poolCode = `Pool ${getPoolLetter(pools.length + 1)}`;
            }
            pools.push({
              poolIndex: idx,
              poolCode,
              groupName: `${poolCode} • ${cls.gender} ${cls.ageGroup} (Pemula)`.slice(0, 120),
              athletes: chunk,
            });
          }
        }
      }
    } else {
      for (let i = 0; i < orderedAthletes.length; i += poolSize) {
        const chunk = orderedAthletes.slice(i, i + poolSize);
        if (chunk.length === 1 && pools.length > 0) {
          pools[pools.length - 1].athletes.push(...chunk);
        } else {
          const idx = pools.length;
          const poolCode = `Pool ${getPoolLetter(idx)}`;
          pools.push({
            poolIndex: idx,
            poolCode,
            groupName: `${poolCode} • ${cls.gender} ${cls.ageGroup} (Pemula)`.slice(0, 120),
            athletes: chunk,
          });
        }
      }
    }

    return {
      ...cls,
      athletes: orderedAthletes,
      pools,
      isDrawn,
      drawnAt,
      drawCount,
      drawnBy,
      hasUndrawnAthletes,
      isManualPlot,
    };
  });

  classes.sort((a, b) => {
    const genderDiff = (GENDER_ORDER[a.gender] ?? 99) - (GENDER_ORDER[b.gender] ?? 99);
    if (genderDiff !== 0) return genderDiff;

    const ageDiff = getAgeGroupRank(a.ageGroup) - getAgeGroupRank(b.ageGroup);
    if (ageDiff !== 0) return ageDiff;

    return a.ageGroup.localeCompare(b.ageGroup, 'id', { sensitivity: 'base' });
  });

  return classes;
}

export interface ManualPoolDraftItem {
  poolCode: string;
  athleteIds: string[];
}

export function buildManualPemulaDrawingPayload(params: {
  cls: Pick<PemulaBracketClass, 'key' | 'drawId' | 'className' | 'gender' | 'ageGroup' | 'athletes' | 'drawCount'>;
  pools: ManualPoolDraftItem[];
  drawnBy?: string | null;
  nowIso?: string;
}): BracketDrawing | null {
  const { cls, pools, drawnBy = 'Ploting Manual (Admin)', nowIso = new Date().toISOString() } = params;
  const validAthleteIds = new Set(cls.athletes.map((a) => a.id));
  if (validAthleteIds.size === 0) return null;

  const seen = new Set<string>();
  const orderedIds: string[] = [];
  const poolAssignments: Record<string, string> = {};
  let fallbackPoolCode = 'Pool A';

  for (let idx = 0; idx < pools.length; idx++) {
    const normalizedCode = normalizePemulaPoolCode(pools[idx].poolCode || `Pool ${getPoolLetter(idx)}`);
    if (idx === 0) fallbackPoolCode = normalizedCode;
    for (const rawId of pools[idx].athleteIds) {
      if (!validAthleteIds.has(rawId) || seen.has(rawId)) continue;
      seen.add(rawId);
      orderedIds.push(rawId);
      poolAssignments[rawId] = normalizedCode;
    }
  }

  for (const ath of cls.athletes) {
    if (!seen.has(ath.id)) {
      seen.add(ath.id);
      orderedIds.push(ath.id);
      poolAssignments[ath.id] = fallbackPoolCode;
    }
  }

  if (orderedIds.length === 0) return null;

  return {
    id: cls.drawId,
    class_key: cls.key,
    class_name: `Pemula • ${cls.className}`,
    gender: cls.gender,
    age_group: cls.ageGroup,
    ordered_athlete_ids: orderedIds,
    pool_assignments: poolAssignments,
    is_manual_plot: true,
    drawn_at: nowIso,
    drawn_by: drawnBy,
    draw_count: Math.max(1, (cls.drawCount || 0) + 1),
  };
}

export interface ExcelPemulaPlotHint {
  poolHint?: string;
  orderHint?: number;
}

export function buildExcelPemulaDrawings(
  importedAthletes: Athlete[],
  hintsByAthleteId: Record<string, ExcelPemulaPlotHint>,
  existingAthletes: Athlete[] = [],
  existingDrawings: Record<string, BracketDrawing> = {},
  drawnBy: string = 'Import Excel (Ploting Manual)',
  nowIso: string = new Date().toISOString()
): BracketDrawing[] {
  const pemulaImported = importedAthletes.filter(
    (a) =>
      (a.level === 'pemula' || a.category_type === 'festival') &&
      a.category_type !== 'speed_kick'
  );
  if (pemulaImported.length === 0) return [];

  const combinedById = new Map<string, Athlete>();
  for (const ath of existingAthletes) combinedById.set(ath.id, ath);
  for (const ath of pemulaImported) combinedById.set(ath.id, ath);

  const affectedClassKeys = new Set<string>();
  for (const ath of pemulaImported) {
    const hint = hintsByAthleteId[ath.id];
    if (hint && (hint.poolHint || typeof hint.orderHint === 'number')) {
      const gender: 'Putra' | 'Putri' | 'Campuran' =
        ath.gender === 'Putri' ? 'Putri' : ath.gender === 'Campuran' ? 'Campuran' : 'Putra';
      const ageGroup = (ath.age_group || 'Pra-Cadet').trim();
      const idBaganVal = (ath.idbagan || '').trim();
      const clsKey = idBaganVal
        ? `pemula|idbagan|${idBaganVal.toLowerCase()}`
        : `pemula|${gender}|${ageGroup.toLowerCase()}`;
      affectedClassKeys.add(clsKey);
    }
  }
  if (affectedClassKeys.size === 0) return [];

  const allClasses = groupPemulaByClass(Array.from(combinedById.values()), existingDrawings, 3);
  const drawingsToSave: BracketDrawing[] = [];

  for (const cls of allClasses) {
    if (!affectedClassKeys.has(cls.key)) continue;
    const prevDraw = existingDrawings[cls.drawId];
    const prevPoolMap = prevDraw?.pool_assignments || {};
    const prevOrderMap = new Map<string, number>();
    (prevDraw?.ordered_athlete_ids || []).forEach((id, idx) => prevOrderMap.set(id, idx));

    const hasAnyPoolHint = cls.athletes.some((a) => Boolean(hintsByAthleteId[a.id]?.poolHint));
    const poolAssignments: Record<string, string> = {};

    const sortedAthletes = [...cls.athletes].sort((a, b) => {
      const hintA = hintsByAthleteId[a.id];
      const hintB = hintsByAthleteId[b.id];
      const poolA = hintA?.poolHint
        ? normalizePemulaPoolCode(hintA.poolHint)
        : prevPoolMap[a.id]
          ? normalizePemulaPoolCode(prevPoolMap[a.id])
          : 'ZZZ';
      const poolB = hintB?.poolHint
        ? normalizePemulaPoolCode(hintB.poolHint)
        : prevPoolMap[b.id]
          ? normalizePemulaPoolCode(prevPoolMap[b.id])
          : 'ZZZ';
      const poolCmp = poolA.localeCompare(poolB, 'id', { numeric: true, sensitivity: 'base' });
      if (poolCmp !== 0) return poolCmp;

      const ordA =
        typeof hintA?.orderHint === 'number'
          ? hintA.orderHint
          : prevOrderMap.has(a.id)
            ? 10000 + (prevOrderMap.get(a.id) || 0)
            : 20000;
      const ordB =
        typeof hintB?.orderHint === 'number'
          ? hintB.orderHint
          : prevOrderMap.has(b.id)
            ? 10000 + (prevOrderMap.get(b.id) || 0)
            : 20000;
      if (ordA !== ordB) return ordA - ordB;

      return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
    });

    if (hasAnyPoolHint) {
      for (const ath of sortedAthletes) {
        const hint = hintsByAthleteId[ath.id];
        if (hint?.poolHint) {
          poolAssignments[ath.id] = normalizePemulaPoolCode(hint.poolHint);
        } else if (prevPoolMap[ath.id]) {
          poolAssignments[ath.id] = normalizePemulaPoolCode(prevPoolMap[ath.id]);
        }
      }
    }

    drawingsToSave.push({
      id: cls.drawId,
      class_key: cls.key,
      class_name: `Pemula • ${cls.className}`,
      gender: cls.gender,
      age_group: cls.ageGroup,
      ordered_athlete_ids: sortedAthletes.map((a) => a.id),
      pool_assignments: Object.keys(poolAssignments).length > 0 ? poolAssignments : null,
      is_manual_plot: true,
      drawn_at: nowIso,
      drawn_by: drawnBy,
      draw_count: Math.max(1, (cls.drawCount || 0) + 1),
    });
  }

  return drawingsToSave;
}

export function buildExcelSpeedKickDrawings(
  importedAthletes: Athlete[],
  hintsByAthleteId: Record<string, ExcelPemulaPlotHint>,
  existingAthletes: Athlete[] = [],
  existingDrawings: Record<string, BracketDrawing> = {},
  drawnBy: string = 'Import Excel (Ploting Manual)',
  nowIso: string = new Date().toISOString()
): BracketDrawing[] {
  const speedKickImported = importedAthletes.filter(
    (a) =>
      a.category_type === 'speed_kick' ||
      (a.category_name || '').toLowerCase().includes('speed kick')
  );
  if (speedKickImported.length === 0) return [];

  const combinedById = new Map<string, Athlete>();
  for (const ath of existingAthletes) combinedById.set(ath.id, ath);
  for (const ath of speedKickImported) combinedById.set(ath.id, ath);

  const affectedClassKeys = new Set<string>();
  for (const ath of speedKickImported) {
    const hint = hintsByAthleteId[ath.id];
    if (hint && (hint.poolHint || typeof hint.orderHint === 'number')) {
      const gender: 'Putra' | 'Putri' | 'Campuran' =
        ath.gender === 'Putri' ? 'Putri' : ath.gender === 'Campuran' ? 'Campuran' : 'Putra';
      const ageGroup = normalizeBracketAgeGroup(ath.age_group, 'Pra-Cadet');
      const idBaganVal = (ath.idbagan || '').trim();
      const clsKey = idBaganVal
        ? `speedkick|idbagan|${idBaganVal.toLowerCase()}`
        : `speedkick|${gender}|${ageGroup.toLowerCase()}`;
      affectedClassKeys.add(clsKey);
    }
  }
  if (affectedClassKeys.size === 0) return [];

  const allClasses = groupSpeedKickAthletes(Array.from(combinedById.values()), existingDrawings, 3);
  const drawingsToSave: BracketDrawing[] = [];

  for (const cls of allClasses) {
    if (!affectedClassKeys.has(cls.key)) continue;
    const prevDraw = existingDrawings[cls.drawId];
    const prevPoolMap = prevDraw?.pool_assignments || {};
    const prevOrderMap = new Map<string, number>();
    (prevDraw?.ordered_athlete_ids || []).forEach((id, idx) => prevOrderMap.set(id, idx));

    const hasAnyPoolHint = cls.athletes.some((a) => Boolean(hintsByAthleteId[a.id]?.poolHint));
    const poolAssignments: Record<string, string> = {};

    const sortedAthletes = [...cls.athletes].sort((a, b) => {
      const hintA = hintsByAthleteId[a.id];
      const hintB = hintsByAthleteId[b.id];
      const poolA = hintA?.poolHint
        ? normalizePemulaPoolCode(hintA.poolHint)
        : prevPoolMap[a.id]
          ? normalizePemulaPoolCode(prevPoolMap[a.id])
          : 'ZZZ';
      const poolB = hintB?.poolHint
        ? normalizePemulaPoolCode(hintB.poolHint)
        : prevPoolMap[b.id]
          ? normalizePemulaPoolCode(prevPoolMap[b.id])
          : 'ZZZ';
      const poolCmp = poolA.localeCompare(poolB, 'id', { numeric: true, sensitivity: 'base' });
      if (poolCmp !== 0) return poolCmp;

      const ordA =
        typeof hintA?.orderHint === 'number'
          ? hintA.orderHint
          : prevOrderMap.has(a.id)
            ? 10000 + (prevOrderMap.get(a.id) || 0)
            : 20000;
      const ordB =
        typeof hintB?.orderHint === 'number'
          ? hintB.orderHint
          : prevOrderMap.has(b.id)
            ? 10000 + (prevOrderMap.get(b.id) || 0)
            : 20000;
      if (ordA !== ordB) return ordA - ordB;

      return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
    });

    if (hasAnyPoolHint) {
      for (const ath of sortedAthletes) {
        const hint = hintsByAthleteId[ath.id];
        if (hint?.poolHint) {
          poolAssignments[ath.id] = normalizePemulaPoolCode(hint.poolHint);
        } else if (prevPoolMap[ath.id]) {
          poolAssignments[ath.id] = normalizePemulaPoolCode(prevPoolMap[ath.id]);
        }
      }
    }

    drawingsToSave.push({
      id: cls.drawId,
      class_key: cls.key,
      class_name: `Speed Kicking • ${cls.className}`,
      gender: cls.gender,
      age_group: cls.ageGroup,
      ordered_athlete_ids: sortedAthletes.map((a) => a.id),
      pool_assignments: Object.keys(poolAssignments).length > 0 ? poolAssignments : null,
      is_manual_plot: true,
      drawn_at: nowIso,
      drawn_by: drawnBy,
      draw_count: Math.max(1, (cls.drawCount || 0) + 1),
    });
  }

  return drawingsToSave;
}

export interface SpeedKickPoolGroup {
  poolIndex: number;
  poolCode: string;
  groupName: string;
  athletes: Athlete[];
}

export interface SpeedKickBracketClass {
  key: string;
  drawId: string;
  className: string;
  ageGroup: string;
  gender: 'Putra' | 'Putri' | 'Campuran';
  athletes: Athlete[];
  pools: SpeedKickPoolGroup[];
  isDrawn: boolean;
  drawnAt: string | null;
  drawCount: number;
  drawnBy: string | null;
  hasUndrawnAthletes: boolean;
}

function normalizeBracketAgeGroup(raw?: string | null, fallback = 'Pra-Cadet'): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return fallback;
  return trimmed
    .replace(/^pra\s*-\s*cadet/i, 'Pra-Cadet')
    .replace(/^pra\s+cadet/i, 'Pra-Cadet');
}

/**
 * Generates a deterministic Firestore-safe document ID for a Speed Kicking Gender & Age Group class.
 */
export function buildSpeedKickDrawId(gender: string, ageGroup: string): string {
  const gSlug = gender.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'putra';
  const aSlug = ageGroup.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'speedkick';
  return `speedkick-${gSlug}-${aSlug}`.slice(0, 120);
}

/**
 * Speed Kicking Grouping Logic (follows the exact same Pool concept as Poomsae Pemula):
 * Groups Speed Kicking athletes by:
 *   1. Jenis Kelamin / Gender (Putra, Putri, Campuran)
 *   2. Kelompok Umur (age_group)
 * Applies saved Drawing order (Urutan Tampil) when available; otherwise sorts A-Z.
 * Divides each class into Pools of 3 (or 4) athletes so every participant wins a medal (Emas, Perak, Perunggu).
 */
export function groupSpeedKickAthletes(
  athletes: Athlete[],
  drawings?: Record<string, BracketDrawing>,
  poolSize: 3 | 4 = 3
): SpeedKickBracketClass[] {
  const eligible = athletes.filter(
    (a) =>
      (a.category_type === 'speed_kick' ||
        (a.category_name || '').toLowerCase().includes('speed kick')) &&
      a.verification_status !== 'ditolak'
  );

  const map = new Map<string, Omit<SpeedKickBracketClass, 'pools'>>();

  for (const ath of eligible) {
    const ageGroup = normalizeBracketAgeGroup(ath.age_group, 'Pra-Cadet');
    const gender: 'Putra' | 'Putri' | 'Campuran' =
      ath.gender === 'Putri' ? 'Putri' : ath.gender === 'Campuran' ? 'Campuran' : 'Putra';

    const idBaganVal = (ath.idbagan || '').trim();
    const key = idBaganVal
      ? `speedkick|idbagan|${idBaganVal.toLowerCase()}`
      : `speedkick|${gender}|${ageGroup.toLowerCase()}`;
    const drawId = idBaganVal
      ? `speedkick-idbagan-${idBaganVal.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`.slice(0, 120)
      : buildSpeedKickDrawId(gender, ageGroup);
    const className = idBaganVal
      ? `${idBaganVal} (${gender} • ${ageGroup} - Speed Kicking)`
      : `${gender} • ${ageGroup} (Speed Kicking)`;

    const existing = map.get(key);
    if (existing) {
      existing.athletes.push(ath);
    } else {
      map.set(key, {
        key,
        drawId,
        className,
        ageGroup,
        gender,
        athletes: [ath],
        isDrawn: false,
        drawnAt: null,
        drawCount: 0,
        drawnBy: null,
        hasUndrawnAthletes: false,
      });
    }
  }

  const classes: SpeedKickBracketClass[] = Array.from(map.values()).map((cls) => {
    const savedDraw = drawings?.[cls.drawId];
    let orderedAthletes: Athlete[];
    let isDrawn = false;
    let drawnAt: string | null = null;
    let drawCount = 0;
    let drawnBy: string | null = null;
    let hasUndrawnAthletes = false;

    if (savedDraw && Array.isArray(savedDraw.ordered_athlete_ids) && savedDraw.ordered_athlete_ids.length > 0) {
      const byId = new Map(cls.athletes.map((a) => [a.id, a]));
      const drawnList: Athlete[] = [];
      const seen = new Set<string>();
      for (const id of savedDraw.ordered_athlete_ids) {
        const found = byId.get(id);
        if (found && !seen.has(id)) {
          drawnList.push(found);
          seen.add(id);
        }
      }
      const remaining = cls.athletes
        .filter((a) => !seen.has(a.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));

      if (drawnList.length > 0) {
        orderedAthletes = [...drawnList, ...remaining];
        isDrawn = true;
        drawnAt = savedDraw.drawn_at || null;
        drawCount = savedDraw.draw_count || 1;
        drawnBy = savedDraw.drawn_by || null;
        hasUndrawnAthletes = remaining.length > 0;
      } else {
        orderedAthletes = [...cls.athletes].sort((a, b) =>
          a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
        );
      }
    } else {
      orderedAthletes = [...cls.athletes].sort((a, b) =>
        a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
      );
    }

    const pools: SpeedKickPoolGroup[] = [];
    const rawPoolAssignments =
      savedDraw?.pool_assignments && typeof savedDraw.pool_assignments === 'object'
        ? savedDraw.pool_assignments
        : null;
    const assignedAthletes = rawPoolAssignments
      ? orderedAthletes.filter((a) => {
          const code = rawPoolAssignments[a.id];
          return typeof code === 'string' && code.trim().length > 0;
        })
      : [];

    if (rawPoolAssignments && assignedAthletes.length > 0) {
      const groupedByPoolCode = new Map<string, Athlete[]>();
      const unassignedAthletes: Athlete[] = [];
      for (const ath of orderedAthletes) {
        const rawCode = rawPoolAssignments[ath.id];
        if (typeof rawCode === 'string' && rawCode.trim().length > 0) {
          const code = normalizePemulaPoolCode(rawCode);
          const list = groupedByPoolCode.get(code) || [];
          list.push(ath);
          groupedByPoolCode.set(code, list);
        } else {
          unassignedAthletes.push(ath);
        }
      }

      const sortedPoolCodes = Array.from(groupedByPoolCode.keys()).sort((a, b) =>
        a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
      );

      for (const poolCode of sortedPoolCodes) {
        const idx = pools.length;
        const poolAthletes = groupedByPoolCode.get(poolCode) || [];
        if (poolAthletes.length === 0) continue;
        pools.push({
          poolIndex: idx,
          poolCode,
          groupName: `${poolCode} • ${cls.className}`.slice(0, 120),
          athletes: poolAthletes,
        });
      }

      if (unassignedAthletes.length > 0) {
        hasUndrawnAthletes = true;
        for (let i = 0; i < unassignedAthletes.length; i += poolSize) {
          const chunk = unassignedAthletes.slice(i, i + poolSize);
          if (chunk.length === 1 && pools.length > 0) {
            pools[pools.length - 1].athletes.push(...chunk);
          } else {
            const idx = pools.length;
            let poolCode = `Pool ${getPoolLetter(idx)}`;
            while (groupedByPoolCode.has(poolCode)) {
              poolCode = `Pool ${getPoolLetter(pools.length + 1)}`;
            }
            pools.push({
              poolIndex: idx,
              poolCode,
              groupName: `${poolCode} • ${cls.className}`.slice(0, 120),
              athletes: chunk,
            });
          }
        }
      }
    } else {
      for (let i = 0; i < orderedAthletes.length; i += poolSize) {
        const chunk = orderedAthletes.slice(i, i + poolSize);
        if (chunk.length === 1 && pools.length > 0) {
          pools[pools.length - 1].athletes.push(...chunk);
        } else {
          const idx = pools.length;
          const poolCode = `Pool ${getPoolLetter(idx)}`;
          pools.push({
            poolIndex: idx,
            poolCode,
            groupName: `${poolCode} • ${cls.className}`.slice(0, 120),
            athletes: chunk,
          });
        }
      }
    }

    return {
      ...cls,
      athletes: orderedAthletes,
      pools,
      isDrawn,
      drawnAt,
      drawCount,
      drawnBy,
      hasUndrawnAthletes,
    };
  });

  classes.sort((a, b) => {
    const genderDiff = (GENDER_ORDER[a.gender] ?? 99) - (GENDER_ORDER[b.gender] ?? 99);
    if (genderDiff !== 0) return genderDiff;

    const ageDiff = getAgeGroupRank(a.ageGroup) - getAgeGroupRank(b.ageGroup);
    if (ageDiff !== 0) return ageDiff;

    return a.ageGroup.localeCompare(b.ageGroup, 'id', { sensitivity: 'base' });
  });

  return classes;
}

/**
 * Evaluates scoring progress & champion standings for a single Speed Kicking pool (1 kelompok).
 * Follows the exact same rule as Poomsae Pemula: Champion / medal labels (Juara 1 Emas,
 * Juara 2 Perak, Juara 3 Perunggu) ONLY appear after EVERY athlete in that pool finishes scoring.
 */
export function evaluateSpeedKickPoolStandings(
  pool: Pick<SpeedKickPoolGroup, 'groupName' | 'athletes'>,
  matches: Match[],
  settings?: TournamentSettings
): PemulaPoolStandingResult {
  const byAthleteId: Record<string, PemulaAthleteStanding> = {};

  const rows = pool.athletes.map((ath, originalIdx) => {
    const candidates = matches.filter(
      (m) =>
        m.athlete_id === ath.id &&
        m.category_type === 'speed_kick' &&
        m.status !== 'dibatalkan'
    );

    const sortedCandidates = [...candidates].sort((a, b) => {
      const aExact = a.group_name === pool.groupName ? 1 : 0;
      const bExact = b.group_name === pool.groupName ? 1 : 0;
      const aDone = a.status === 'selesai' ? 1 : 0;
      const bDone = b.status === 'selesai' ? 1 : 0;
      if (aExact !== bExact && (aDone || bDone)) {
        if (aExact && aDone && !(bExact && bDone)) return -1;
        if (bExact && bDone && !(aExact && aDone)) return 1;
      }
      if (aDone !== bDone) return bDone - aDone;
      if (aExact !== bExact) return bExact - aExact;
      return (b.updated_at || '').localeCompare(a.updated_at || '');
    });

    const match = sortedCandidates[0] || null;
    const breakdown = match ? getMatchJudgeScoreBreakdown(match, settings) : null;
    const requiredJudgeCount = settings?.judges_per_session === 5 ? 5 : 3;
    const submittedJudgeCount = breakdown?.submittedJudgeCount ?? 0;
    const rawScore =
      match && typeof match.speed_kick_total_points === 'number' && match.speed_kick_total_points > 0
        ? match.speed_kick_total_points
        : match && typeof match.final_score === 'number' && match.final_score > 0
          ? match.final_score
          : breakdown && typeof breakdown.overallAverage === 'number' && breakdown.overallAverage > 0
            ? breakdown.overallAverage
            : null;

    const allJudgesSubmitted =
      submittedJudgeCount >= requiredJudgeCount && rawScore !== null && rawScore > 0;
    const isScored = Boolean(
      match && rawScore !== null && rawScore > 0 && (match.status === 'selesai' || allJudgesSubmitted)
    );
    const isInProgress = Boolean(
      match && !isScored && (match.status === 'aktif' || match.is_current || submittedJudgeCount > 0)
    );

    return {
      athleteId: ath.id,
      originalIdx,
      match,
      score: rawScore,
      isScored,
      isInProgress,
      submittedJudgeCount,
      requiredJudgeCount,
    };
  });

  const completedCount = rows.filter((r) => r.isScored).length;
  const totalCount = pool.athletes.length;
  const isPoolCompleted = totalCount > 0 && completedCount === totalCount;

  const rankByAthlete = new Map<string, number>();
  if (isPoolCompleted) {
    const ranked = [...rows].sort((a, b) => {
      const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
      if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
      return a.originalIdx - b.originalIdx;
    });
    ranked.forEach((item, idx) => {
      rankByAthlete.set(item.athleteId, idx + 1);
    });
  }

  for (const row of rows) {
    const rank = isPoolCompleted ? (rankByAthlete.get(row.athleteId) ?? null) : null;
    const medalInfo = rank !== null ? determinePemulaMedal(rank) : null;
    const juaraLabel =
      rank === null
        ? null
        : rank === 1
          ? 'Juara 1'
          : rank === 2
            ? 'Juara 2'
            : 'Juara 3';

    byAthleteId[row.athleteId] = {
      athleteId: row.athleteId,
      match: row.match,
      score: row.score,
      isScored: row.isScored,
      isInProgress: row.isInProgress,
      submittedJudgeCount: row.submittedJudgeCount,
      requiredJudgeCount: row.requiredJudgeCount,
      rank,
      juaraLabel,
      medalInfo,
    };
  }

  return {
    isPoolCompleted,
    completedCount,
    totalCount,
    byAthleteId,
  };
}

export function determinePemulaMedal(rank: number): {
  medal: 'Emas' | 'Perak' | 'Perunggu';
  color: string;
} {
  if (rank === 1) return { medal: 'Emas', color: 'bg-amber-400 text-amber-950 border-amber-300' };
  if (rank === 2) return { medal: 'Perak', color: 'bg-slate-300 text-slate-800 border-slate-400' };
  return { medal: 'Perunggu', color: 'bg-amber-700/80 text-white border-amber-600' };
}

export interface PemulaAthleteStanding {
  athleteId: string;
  match: Match | null;
  score: number | null;
  isScored: boolean;
  isInProgress: boolean;
  submittedJudgeCount: number;
  requiredJudgeCount: number;
  rank: number | null;
  juaraLabel: string | null;
  medalInfo: { medal: 'Emas' | 'Perak' | 'Perunggu'; color: string } | null;
}

export interface PemulaPoolStandingResult {
  isPoolCompleted: boolean;
  completedCount: number;
  totalCount: number;
  byAthleteId: Record<string, PemulaAthleteStanding>;
}

/**
 * Evaluates scoring progress & champion standings for a single Pemula pool (1 kelompok).
 * Champion / medal labels (Juara 1 Emas, Juara 2 Perak, Juara 3 Perunggu) are ONLY populated
 * after EVERY athlete in that pool has completed scoring (status === 'selesai' or all judges
 * submitted with valid score).
 */
export function evaluatePemulaPoolStandings(
  pool: Pick<PemulaPoolGroup, 'groupName' | 'athletes'>,
  matches: Match[],
  settings?: TournamentSettings
): PemulaPoolStandingResult {
  const byAthleteId: Record<string, PemulaAthleteStanding> = {};
  const requiredJudgeCount = settings?.judges_per_session === 5 ? 5 : 3;

  const rows = pool.athletes.map((ath, originalIdx) => {
    const candidates = matches.filter(
      (m) =>
        m.athlete_id === ath.id &&
        m.category_type !== 'speed_kick' &&
        m.status !== 'dibatalkan' &&
        (m.level === 'pemula' || m.category_type === 'festival' || m.group_name === pool.groupName)
    );

    // Prefer exact pool match that is completed -> any completed match -> most judge submissions -> exact pool match -> latest match
    const sortedCandidates = [...candidates].sort((a, b) => {
      const aExact = a.group_name === pool.groupName ? 1 : 0;
      const bExact = b.group_name === pool.groupName ? 1 : 0;
      const aDone = a.status === 'selesai' ? 1 : 0;
      const bDone = b.status === 'selesai' ? 1 : 0;
      if (aExact !== bExact && (aDone || bDone)) {
        if (aExact && aDone && !(bExact && bDone)) return -1;
        if (bExact && bDone && !(aExact && aDone)) return 1;
      }
      if (aDone !== bDone) return bDone - aDone;
      const aSub = getMatchJudgeScoreBreakdown(a, settings).submittedJudgeCount;
      const bSub = getMatchJudgeScoreBreakdown(b, settings).submittedJudgeCount;
      if (aSub !== bSub) return bSub - aSub;
      if (aExact !== bExact) return bExact - aExact;
      return (b.updated_at || '').localeCompare(a.updated_at || '');
    });

    const match = sortedCandidates[0] || null;
    const breakdown = match ? getMatchJudgeScoreBreakdown(match, settings) : null;
    const submittedJudgeCount = breakdown?.submittedJudgeCount ?? 0;
    const rawScore =
      match && typeof match.final_score === 'number' && match.final_score > 0
        ? match.final_score
        : breakdown && typeof breakdown.overallAverage === 'number' && breakdown.overallAverage > 0
          ? breakdown.overallAverage
          : null;

    const allJudgesSubmitted =
      submittedJudgeCount >= requiredJudgeCount && rawScore !== null && rawScore > 0;
    const isScored = Boolean(
      match &&
        rawScore !== null &&
        rawScore > 0 &&
        (match.status === 'selesai' || allJudgesSubmitted)
    );
    const isInProgress = Boolean(
      match &&
        !isScored &&
        (match.status === 'aktif' || match.is_current || submittedJudgeCount > 0)
    );

    // Tie-breaker metrics (WT standard: presentation average -> accuracy average)
    let presentationAvg = 0;
    let accuracyAvg = 0;
    if (match && settings) {
      const f1 = calculateFormScore(match.scores?.form1_scores || {}, settings);
      const f2 = calculateFormScore(match.scores?.form2_scores || {}, settings);
      if (f1.submittedCount > 0 && f2.submittedCount > 0) {
        presentationAvg = (f1.presentationAvg + f2.presentationAvg) / 2;
        accuracyAvg = (f1.accuracyAvg + f2.accuracyAvg) / 2;
      } else if (f1.submittedCount > 0) {
        presentationAvg = f1.presentationAvg;
        accuracyAvg = f1.accuracyAvg;
      } else if (f2.submittedCount > 0) {
        presentationAvg = f2.presentationAvg;
        accuracyAvg = f2.accuracyAvg;
      }
    }

    return {
      athleteId: ath.id,
      originalIdx,
      match,
      score: rawScore,
      isScored,
      isInProgress,
      submittedJudgeCount,
      presentationAvg,
      accuracyAvg,
    };
  });

  const completedCount = rows.filter((r) => r.isScored).length;
  const totalCount = pool.athletes.length;
  const isPoolCompleted = totalCount > 0 && completedCount === totalCount;

  const rankByAthlete = new Map<string, number>();
  if (isPoolCompleted) {
    const ranked = [...rows].sort((a, b) => {
      const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
      if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
      const presDiff = b.presentationAvg - a.presentationAvg;
      if (Math.abs(presDiff) > 0.0001) return presDiff;
      const accDiff = b.accuracyAvg - a.accuracyAvg;
      if (Math.abs(accDiff) > 0.0001) return accDiff;
      return a.originalIdx - b.originalIdx;
    });
    ranked.forEach((item, idx) => {
      rankByAthlete.set(item.athleteId, idx + 1);
    });
  }

  for (const row of rows) {
    const rank = isPoolCompleted ? (rankByAthlete.get(row.athleteId) ?? null) : null;
    const medalInfo = rank !== null ? determinePemulaMedal(rank) : null;
    const juaraLabel =
      rank === null
        ? null
        : rank === 1
          ? 'Juara 1'
          : rank === 2
            ? 'Juara 2'
            : 'Juara 3';

    byAthleteId[row.athleteId] = {
      athleteId: row.athleteId,
      match: row.match,
      score: row.score,
      isScored: row.isScored,
      isInProgress: row.isInProgress,
      submittedJudgeCount: row.submittedJudgeCount,
      requiredJudgeCount,
      rank,
      juaraLabel,
      medalInfo,
    };
  }

  return {
    isPoolCompleted,
    completedCount,
    totalCount,
    byAthleteId,
  };
}

export interface PrestasiAthleteProgress {
  athleteId: string;
  match: Match | null;
  score: number | null;
  isScored: boolean;
  isInProgress: boolean;
  round: string | null;
}

export interface PrestasiClassProgressResult {
  isClassCompleted: boolean;
  completedCount: number;
  totalCount: number;
  byAthleteId: Record<string, PrestasiAthleteProgress>;
}

/**
 * Evaluates scoring progress for a Prestasi bracket class (per athlete and for the whole class).
 * An athlete is considered "selesai dinilai" if they have a completed Prestasi match (status === 'selesai')
 * with a valid score (> 0). The class is completed when every athlete in the class is scored.
 */
export function evaluatePrestasiClassProgress(
  cls: Pick<PrestasiBracketClass, 'className' | 'athletes'>,
  matches: Match[],
  settings?: TournamentSettings
): PrestasiClassProgressResult {
  const byAthleteId: Record<string, PrestasiAthleteProgress> = {};
  const classLabel = cls.className.slice(0, 120);

  let completedCount = 0;

  for (const ath of cls.athletes) {
    const candidates = matches.filter(
      (m) =>
        m.athlete_id === ath.id &&
        m.category_type !== 'speed_kick' &&
        m.status !== 'dibatalkan' &&
        (m.level === 'prestasi' || m.group_name === classLabel)
    );

    const sortedCandidates = [...candidates].sort((a, b) => {
      const aDone = a.status === 'selesai' ? 1 : 0;
      const bDone = b.status === 'selesai' ? 1 : 0;
      if (aDone !== bDone) return bDone - aDone;
      // Prefer final over penyisihan if both completed
      const aFinal = a.round === 'final' ? 1 : 0;
      const bFinal = b.round === 'final' ? 1 : 0;
      if (aFinal !== bFinal) return bFinal - aFinal;
      const aExact = a.group_name === classLabel ? 1 : 0;
      const bExact = b.group_name === classLabel ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return (b.updated_at || '').localeCompare(a.updated_at || '');
    });

    const match = sortedCandidates[0] || null;
    const breakdown = match ? getMatchJudgeScoreBreakdown(match, settings) : null;
    const rawScore =
      match && typeof match.final_score === 'number' && match.final_score > 0
        ? match.final_score
        : breakdown && typeof breakdown.overallAverage === 'number' && breakdown.overallAverage > 0
          ? breakdown.overallAverage
          : null;

    const isScored = Boolean(match && match.status === 'selesai' && rawScore !== null && rawScore > 0);
    const isInProgress = Boolean(match && !isScored && (match.status === 'aktif' || match.is_current));
    if (isScored) completedCount++;

    byAthleteId[ath.id] = {
      athleteId: ath.id,
      match,
      score: rawScore,
      isScored,
      isInProgress,
      round: match?.round || null,
    };
  }

  const totalCount = cls.athletes.length;
  const isClassCompleted = totalCount > 0 && completedCount === totalCount;

  return {
    isClassCompleted,
    completedCount,
    totalCount,
    byAthleteId,
  };
}

export interface SpeedKickPointConfig {
  punchPoint: number;
  bodyPoint: number;
  headPoint: number;
  spinHeadPoint: number;
}

export interface SpeedKickCalculationResult {
  punches: number;
  body_kicks: number;
  head_kicks: number;
  spin_head_kicks: number;
  total_strikes: number;
  total_points: number;
}

function clampSpeedKickPoint(val: unknown, fallback: number): number {
  if (val === '' || val === null || val === undefined) return fallback;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? Math.max(0, Math.min(20, num)) : fallback;
}

export function isLegacyPrePunchSpeedKickSettings(
  settings?: Partial<TournamentSettings> | null
): boolean {
  if (!settings) return false;
  const hasExplicitPunch =
    typeof settings.speed_kick_punch_point === 'number' &&
    Number.isFinite(settings.speed_kick_punch_point);
  return (
    !hasExplicitPunch &&
    settings.speed_kick_head_point === 3 &&
    settings.speed_kick_spin_head_point === 4
  );
}

export function resolveSpeedKickPointConfig(
  settings?: Partial<TournamentSettings> | null
): SpeedKickPointConfig {
  if (!settings) {
    return {
      punchPoint: 1.0,
      bodyPoint: 1.0,
      headPoint: 2.0,
      spinHeadPoint: 2.0,
    };
  }

  const isLegacyDefaults = isLegacyPrePunchSpeedKickSettings(settings);

  return {
    punchPoint: clampSpeedKickPoint(settings.speed_kick_punch_point, 1.0),
    bodyPoint: clampSpeedKickPoint(settings.speed_kick_body_point, 1.0),
    headPoint: isLegacyDefaults
      ? 2.0
      : clampSpeedKickPoint(settings.speed_kick_head_point, 2.0),
    spinHeadPoint: isLegacyDefaults
      ? 2.0
      : clampSpeedKickPoint(settings.speed_kick_spin_head_point, 2.0),
  };
}

export function normalizeTournamentSettingsSpeedKick(
  settings: TournamentSettings
): TournamentSettings {
  const cfg = resolveSpeedKickPointConfig(settings);
  return {
    ...settings,
    speed_kick_punch_point: cfg.punchPoint,
    speed_kick_body_point: cfg.bodyPoint,
    speed_kick_head_point: cfg.headPoint,
    speed_kick_spin_head_point: cfg.spinHeadPoint,
  };
}

export function mergeTournamentSettingsWithDefaults(
  defaults: TournamentSettings,
  raw: Partial<TournamentSettings> | null | undefined
): TournamentSettings {
  if (!raw) return normalizeTournamentSettingsSpeedKick(defaults);
  const upgradedRaw: Partial<TournamentSettings> = isLegacyPrePunchSpeedKickSettings(raw)
    ? {
        ...raw,
        speed_kick_punch_point: 1.0,
        speed_kick_body_point:
          typeof raw.speed_kick_body_point === 'number' &&
          Number.isFinite(raw.speed_kick_body_point)
            ? raw.speed_kick_body_point
            : 1.0,
        speed_kick_head_point: 2.0,
        speed_kick_spin_head_point: 2.0,
      }
    : raw;

  return normalizeTournamentSettingsSpeedKick({
    ...defaults,
    ...upgradedRaw,
  });
}

export function calculateSpeedKickJudgePoints(
  counts: {
    punches?: number;
    body_kicks?: number;
    head_kicks?: number;
    spin_head_kicks?: number;
  },
  settings?: Partial<TournamentSettings> | null
): SpeedKickCalculationResult {
  const cfg = resolveSpeedKickPointConfig(settings);
  const punches = Math.max(0, Math.round(Number(counts.punches) || 0));
  const body_kicks = Math.max(0, Math.round(Number(counts.body_kicks) || 0));
  const head_kicks = Math.max(0, Math.round(Number(counts.head_kicks) || 0));
  const spin_head_kicks = Math.max(0, Math.round(Number(counts.spin_head_kicks) || 0));

  const rawPoints =
    punches * cfg.punchPoint +
    body_kicks * cfg.bodyPoint +
    head_kicks * cfg.headPoint +
    spin_head_kicks * cfg.spinHeadPoint;

  const total_points = Math.round((rawPoints + Number.EPSILON) * 10) / 10;

  return {
    punches,
    body_kicks,
    head_kicks,
    spin_head_kicks,
    total_strikes: punches + body_kicks + head_kicks + spin_head_kicks,
    total_points,
  };
}

