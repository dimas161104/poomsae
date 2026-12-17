import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatScore(score: number | null | undefined, decimals: number = 3): string {
  if (score === null || score === undefined || isNaN(score)) return "0.000";
  return score.toFixed(decimals);
}

export function formatScore2(score: number | null | undefined): string {
  if (score === null || score === undefined || isNaN(score)) return "0.00";
  return score.toFixed(2);
}

export function calculatePoomsaeFinalScore(
  scores: { total_score: number; is_submitted?: boolean }[],
  cutoffHighLow: boolean = true
): {
  finalScore: number;
  highestIndex: number;
  lowestIndex: number;
  countedScores: number[];
} {
  const validScores = scores.map((s, idx) => ({ score: Number(s.total_score) || 0, originalIdx: idx }));
  
  if (validScores.length === 0) {
    return { finalScore: 0, highestIndex: -1, lowestIndex: -1, countedScores: [] };
  }

  if (validScores.length < 5 || !cutoffHighLow) {
    const sum = validScores.reduce((acc, curr) => acc + curr.score, 0);
    const avg = sum / validScores.length;
    return {
      finalScore: Math.round(avg * 1000) / 1000,
      highestIndex: -1,
      lowestIndex: -1,
      countedScores: validScores.map(v => v.score),
    };
  }

  // Find max and min
  let maxIdx = 0;
  let minIdx = 0;
  for (let i = 1; i < validScores.length; i++) {
    if (validScores[i].score > validScores[maxIdx].score) maxIdx = i;
    if (validScores[i].score < validScores[minIdx].score) minIdx = i;
  }

  // If min and max happen to be the same index (e.g. all equal scores), pick different indices
  if (maxIdx === minIdx && validScores.length >= 2) {
    minIdx = maxIdx === 0 ? 1 : 0;
  }

  const counted = validScores.filter((_, idx) => idx !== maxIdx && idx !== minIdx);
  const sum = counted.reduce((acc, curr) => acc + curr.score, 0);
  const avg = sum / counted.length;

  return {
    finalScore: Math.round(avg * 1000) / 1000,
    highestIndex: maxIdx,
    lowestIndex: minIdx,
    countedScores: counted.map(c => c.score),
  };
}

export function parseYouTubeTimestampSeconds(url: string | null | undefined): number | null {
  if (!url) return null;
  const match = url.match(/[?&#](?:t|start)=([^&#]+)/i);
  if (!match || !match[1]) return null;
  const raw = decodeURIComponent(match[1]).trim().toLowerCase();
  if (!raw) return null;

  // Plain integer seconds, optionally with trailing 's' (e.g. "85" or "85s")
  if (/^\d+s?$/.test(raw)) {
    const secs = parseInt(raw.replace(/s$/, ''), 10);
    return secs > 0 ? Math.min(7200, secs) : null;
  }

  // Compound YouTube duration (e.g. "1h2m30s", "1m25s", "2m")
  const hmsMatch = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (hmsMatch && (hmsMatch[1] || hmsMatch[2] || hmsMatch[3])) {
    const hours = parseInt(hmsMatch[1] || '0', 10);
    const mins = parseInt(hmsMatch[2] || '0', 10);
    const secs = parseInt(hmsMatch[3] || '0', 10);
    const total = hours * 3600 + mins * 60 + secs;
    return total > 0 ? Math.min(7200, total) : null;
  }

  // MM:SS or HH:MM:SS format
  const colonParts = raw.split(':');
  if (colonParts.length >= 2 && colonParts.length <= 3 && colonParts.every((p) => /^\d+$/.test(p))) {
    const nums = colonParts.map((p) => parseInt(p, 10));
    const total =
      nums.length === 3 ? nums[0] * 3600 + nums[1] * 60 + nums[2] : nums[0] * 60 + nums[1];
    return total > 0 ? Math.min(7200, total) : null;
  }

  return null;
}

export function splitSecondsToMinSec(totalSeconds: number | null | undefined): {
  minutes: number;
  seconds: number;
} {
  if (typeof totalSeconds !== 'number' || !Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return { minutes: 0, seconds: 0 };
  }
  const clamped = Math.max(0, Math.min(7200, Math.round(totalSeconds)));
  return {
    minutes: Math.floor(clamped / 60),
    seconds: clamped % 60,
  };
}

export function combineMinSecToSeconds(
  minutesInput: string | number | null | undefined,
  secondsInput: string | number | null | undefined
): number | null {
  const rawMin = typeof minutesInput === 'string' ? minutesInput.trim() : minutesInput;
  const rawSec = typeof secondsInput === 'string' ? secondsInput.trim() : secondsInput;
  const minVal = rawMin === '' || rawMin === null || rawMin === undefined ? 0 : Number(rawMin);
  const secVal = rawSec === '' || rawSec === null || rawSec === undefined ? 0 : Number(rawSec);
  if (!Number.isFinite(minVal) || !Number.isFinite(secVal)) return null;
  const safeMin = Math.max(0, Math.floor(minVal));
  const safeSec = Math.max(0, Math.floor(secVal));
  const total = safeMin * 60 + safeSec;
  if (total <= 0) return null;
  return Math.min(7200, total);
}

export function formatMinSecLabel(totalSeconds: number | null | undefined): string | null {
  if (typeof totalSeconds !== 'number' || !Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return null;
  }
  const { minutes, seconds } = splitSecondsToMinSec(totalSeconds);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function getYouTubeEmbedUrl(
  url: string | null | undefined,
  overrideStartSeconds?: number | null
): string | null {
  if (!url) return null;

  const explicitStart =
    typeof overrideStartSeconds === 'number' &&
    Number.isFinite(overrideStartSeconds) &&
    overrideStartSeconds > 0
      ? Math.min(7200, Math.round(overrideStartSeconds))
      : null;
  const startSeconds = explicitStart ?? parseYouTubeTimestampSeconds(url);
  const startParam = startSeconds ? `&start=${startSeconds}` : '';

  // Support standard youtube.com, youtu.be, shorts, live, and embed URLs
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|shorts\/|live\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);

  if (match && match[2].length === 11) {
    return `https://www.youtube.com/embed/${match[2]}?autoplay=1&enablejsapi=1&rel=0${startParam}`;
  }

  // If it's already an embed url without 11-char match fallback
  if (url.includes('youtube.com/embed/')) {
    if (startSeconds && !/[?&]start=/.test(url)) {
      return `${url}${url.includes('?') ? '&' : '?'}start=${startSeconds}`;
    }
    return url;
  }

  return url;
}

export function getInitials(name: string): string {
  if (!name) return "AT";
  return name
    .trim()
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export type ArenaCode = 'A' | 'B' | 'C' | 'D';
export const ALL_ARENA_CODES: ArenaCode[] = ['A', 'B', 'C', 'D'];

export function getActiveArenaCodes(arenaCount?: number): ArenaCode[] {
  const count = Math.max(1, Math.min(ALL_ARENA_CODES.length, Math.round(Number(arenaCount) || 3)));
  return ALL_ARENA_CODES.slice(0, count);
}

export function buildArenaNames(arenaCount?: number): string[] {
  return getActiveArenaCodes(arenaCount).map((code) => `Lapangan ${code}`);
}

export function isSpeedKickEntry(
  entry?: { category_type?: string | null; category_id?: string | null; category_name?: string | null } | null
): boolean {
  if (!entry) return false;
  if (entry.category_type === 'speed_kick') return true;
  if (entry.category_type === 'prestasi' || entry.category_type === 'festival') return false;
  const catId = (entry.category_id || '').toLowerCase();
  const catName = (entry.category_name || '').toLowerCase();
  return catId.includes('speed_kick') || catName.includes('speed kick');
}

export function getSportBranch(
  entry?: { category_type?: string | null; category_id?: string | null; category_name?: string | null } | null
): 'poomsae' | 'speed_kick' {
  return isSpeedKickEntry(entry) ? 'speed_kick' : 'poomsae';
}

export function formatSpeedKickCategoryName(
  ageGroup?: string | null,
  gender?: string | null
): string {
  const safeAge = (ageGroup || 'Senior').trim();
  const safeGender = gender === 'Putri' ? 'Putri' : 'Putra';
  return `Speed Kicking ${safeAge} ${safeGender}`;
}
