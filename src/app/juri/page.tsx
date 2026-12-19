'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Shield,
  Video,
  Undo2,
  Send,
  CheckCircle,
  AlertTriangle,
  Zap,
  Database,
  ArrowLeft,
  LogOut,
  Tv,
  Lock,
  Award,
} from 'lucide-react';
import { MiniMediaPreview } from '@/components/shared/mini-media-preview';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  formatScore,
  formatScore2,
  formatMinSecLabel,
  getYouTubeEmbedUrl,
  getActiveArenaCodes,
  type ArenaCode,
} from '@/lib/utils';
import { dbService } from '@/lib/db-service';
import { clearAllSessions, getRoleSession, setRoleSession } from '@/lib/session';
import { Match, TournamentSettings } from '@/types/database';
import {
  calculateSpeedKickJudgePoints,
  getRequiredFormsCount,
  resolveJudgeScoringMode,
  resolveJudgeVideoConfig,
  resolveSpeedKickPointConfig,
  isFreestyleMatch,
} from '@/lib/bracket-logic';
import { useFirebaseAuth } from '@/components/shared/firebase-provider';

function PresentationSlider({
  label,
  value,
  min = 0.5,
  max = 2.0,
  step = 0.1,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  disabled: boolean;
  onChange: (nextValue: number) => void;
}) {
  const blockNativeJumpRef = useRef(false);

  const precision = step < 0.1 ? 100 : 10;
  const clampAndRound = (raw: number) => {
    const clamped = Math.max(min, Math.min(max, raw));
    return Math.round(clamped * precision) / precision;
  };

  const nudge = (delta: number) => {
    if (disabled) return;
    onChange(clampAndRound(value + delta));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLInputElement>) => {
    if (disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const thumbRadius = 9;
    const usableWidth = Math.max(1, rect.width - thumbRadius * 2);
    const ratio = (value - min) / (max - min);
    const thumbX = rect.left + thumbRadius + ratio * usableWidth;
    const distFromThumb = e.clientX - thumbX;

    if (Math.abs(distFromThumb) > 14) {
      e.preventDefault();
      blockNativeJumpRef.current = true;
      nudge(distFromThumb < 0 ? -step : step);
      e.currentTarget.focus();
    } else {
      blockNativeJumpRef.current = false;
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (blockNativeJumpRef.current) {
      blockNativeJumpRef.current = false;
      return;
    }
    onChange(clampAndRound(parseFloat(e.target.value)));
  };

  const resetBlock = () => {
    blockNativeJumpRef.current = false;
  };

  return (
    <div>
      <div className="flex justify-between items-center text-[10px] leading-none mb-0.5">
        <span className="font-bold text-slate-700 truncate mr-1">{label}</span>
        <span className="font-mono tabular-nums font-black text-[#C8102E] shrink-0">{value.toFixed(2)}</span>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={disabled || value <= min}
          onClick={() => nudge(-step)}
          aria-label={`Kurangi ${label} ${step}`}
          className="w-5 h-5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-95 text-slate-700 font-black text-xs leading-none flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          -
        </button>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onPointerDown={handlePointerDown}
          onPointerUp={resetBlock}
          onPointerCancel={resetBlock}
          onChange={handleChange}
          aria-label={label}
          className="flex-1 h-4 accent-[#C8102E] cursor-pointer block"
        />
        <button
          type="button"
          disabled={disabled || value >= max}
          onClick={() => nudge(step)}
          aria-label={`Tambah ${label} ${step}`}
          className="w-5 h-5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-95 text-slate-700 font-black text-xs leading-none flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          +
        </button>
      </div>
    </div>
  );
}

interface FreestyleTechValues {
  jumpSideKick: number;
  multipleJumpKick: number;
  spinKickGradient: number;
  kyeorugiKicks: number;
  acrobaticActions: number;
  basicMovements: number;
}

interface FreestylePresValues {
  creativity: number;
  harmony: number;
  expressionEnergy: number;
  musicChoreography: number;
}

const DEFAULT_FS_TECH: FreestyleTechValues = {
  jumpSideKick: 0.60,
  multipleJumpKick: 0.60,
  spinKickGradient: 0.60,
  kyeorugiKicks: 0.60,
  acrobaticActions: 0.60,
  basicMovements: 0.60,
};

const DEFAULT_FS_PRES: FreestylePresValues = {
  creativity: 0.60,
  harmony: 0.60,
  expressionEnergy: 0.60,
  musicChoreography: 0.60,
};

export default function JudgeStationPage() {
  const router = useRouter();
  const {
    authReady,
    judgeSession,
    isJudgeCloudSynced,
    signInJudgeWithCodePin,
    signOutFirebase,
  } = useFirebaseAuth();
  const [selectedArena, setSelectedArena] = useState<ArenaCode>('A');
  const [judgePosition, setJudgePosition] = useState<string>('J1');
  const [judgeName, setJudgeName] = useState<string>('Juri');
  const [activeFormTab, setActiveFormTab] = useState<1 | 2>(1);
  const [miniMediaOpen, setMiniMediaOpen] = useState(false);
  const autoReconnectAttemptedRef = useRef(false);
  
  const [settings, setSettings] = useState<TournamentSettings>(dbService.getSettings());
  const [activeMatch, setActiveMatch] = useState<Match | undefined>(dbService.getCurrentMatch('A'));
  const [athletesList, setAthletesList] = useState(() => dbService.getAthletes());
  const activeArenas = getActiveArenaCodes(settings.arena_count);
  const activeAthlete = activeMatch
    ? athletesList.find((a) => a.id === activeMatch.athlete_id) || activeMatch.athlete
    : undefined;
  // Scoring mode is strictly driven by the Operator's active match (Poomsae vs Speed Kicking)
  const mode: 'poomsae' | 'speed_kick' = resolveJudgeScoringMode(activeMatch, activeAthlete);
  const prevMatchContextRef = useRef<string | undefined>(undefined);
  const prevActiveFormRef = useRef<number | undefined>(undefined);

  // Poomsae Scoring State (Form 1)
  const [accuracy1, setAccuracy1] = useState<number>(4.00);
  const [minorCount1, setMinorCount1] = useState<number>(0);
  const [majorCount1, setMajorCount1] = useState<number>(0);
  const [speedPower1, setSpeedPower1] = useState<number>(2.00);
  const [rhythmTempo1, setRhythmTempo1] = useState<number>(2.00);
  const [expression1, setExpression1] = useState<number>(2.00);
  const [gamjeomCount1, setGamjeomCount1] = useState<number>(0);
  const [history1, setHistory1] = useState<string[]>([]);

  // Poomsae Scoring State (Form 2)
  const [accuracy2, setAccuracy2] = useState<number>(4.00);
  const [minorCount2, setMinorCount2] = useState<number>(0);
  const [majorCount2, setMajorCount2] = useState<number>(0);
  const [speedPower2, setSpeedPower2] = useState<number>(2.00);
  const [rhythmTempo2, setRhythmTempo2] = useState<number>(2.00);
  const [expression2, setExpression2] = useState<number>(2.00);
  const [gamjeomCount2, setGamjeomCount2] = useState<number>(0);
  const [history2, setHistory2] = useState<string[]>([]);

  // Poomsae Variant Selection (Recognized standard vs Freestyle WT 6.0 + 4.0)
  // Strictly automated based on the athlete's category/match
  const matchIsFreestyle =
    isFreestyleMatch(activeMatch, activeAthlete) ||
    Boolean(activeMatch?.scores?.form1_scores?.[judgePosition]?.is_freestyle) ||
    Boolean(activeMatch?.scores?.form2_scores?.[judgePosition]?.is_freestyle);
  const poomsaeVariant: 'recognized' | 'freestyle' = matchIsFreestyle ? 'freestyle' : 'recognized';

  // Freestyle Scoring State (Form 1)
  const [fsTech1, setFsTech1] = useState<FreestyleTechValues>(DEFAULT_FS_TECH);
  const [fsPres1, setFsPres1] = useState<FreestylePresValues>(DEFAULT_FS_PRES);

  // Freestyle Scoring State (Form 2)
  const [fsTech2, setFsTech2] = useState<FreestyleTechValues>(DEFAULT_FS_TECH);
  const [fsPres2, setFsPres2] = useState<FreestylePresValues>(DEFAULT_FS_PRES);

  // Speed Kick State
  const [punches, setPunches] = useState<number>(0);
  const [bodyKicks, setBodyKicks] = useState<number>(0);
  const [headKicks, setHeadKicks] = useState<number>(0);
  const [spinHeadKicks, setSpinHeadKicks] = useState<number>(0);
  const [speedKickHistory, setSpeedKickHistory] = useState<string[]>([]);

  // Submission State (tracked per form so Form 1 submission never corrupts or locks Form 2)
  const [isForm1Submitted, setIsForm1Submitted] = useState<boolean>(false);
  const [isForm2Submitted, setIsForm2Submitted] = useState<boolean>(false);
  const [isSpeedKickSubmitted, setIsSpeedKickSubmitted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [hasEvaluatedForm2, setHasEvaluatedForm2] = useState<boolean>(false);
  const isSubmitted =
    mode === 'speed_kick'
      ? isSpeedKickSubmitted
      : activeFormTab === 2
        ? isForm2Submitted
        : isForm1Submitted;

  // Sync with judge session on mount & reconnect cloud session silently via saved Kode Juri + PIN
  useEffect(() => {
    const sess = getRoleSession('juri');
    if (sess) {
      queueMicrotask(() => {
        if (sess.arena) setSelectedArena(sess.arena);
        if (sess.position) setJudgePosition(sess.position);
        if (sess.judge_name) {
          setJudgeName(sess.judge_name);
        } else if (sess.judge_code) {
          setJudgeName(`Juri (${sess.judge_code})`);
        }
      });
      if (sess.judge_name && sess.position && sess.arena) {
        void dbService.reportActiveJudgeToRoster(sess.arena, sess.position, sess.judge_name);
      }
    }
  }, []);

  useEffect(() => {
    if (!judgeSession) return;
    // Never let another tab's shared Firebase judgeSession hijack this tab's own sessionStorage identity
    const tabSess = getRoleSession('juri');
    const sameJudgeOrUnset =
      !tabSess ||
      !tabSess.judge_code ||
      tabSess.judge_code.trim().toUpperCase() === judgeSession.judge_code.trim().toUpperCase();

    if (!sameJudgeOrUnset) return;

    queueMicrotask(() => {
      if (judgeSession.judge_name) setJudgeName(judgeSession.judge_name);
      if (judgeSession.position) setJudgePosition(judgeSession.position);
      if (judgeSession.arena) setSelectedArena(judgeSession.arena);
    });
    void dbService.reportActiveJudgeToRoster(
      judgeSession.arena,
      judgeSession.position,
      judgeSession.judge_name
    );
  }, [judgeSession]);

  useEffect(() => {
    if (!authReady || isJudgeCloudSynced || autoReconnectAttemptedRef.current) return;
    const sess = getRoleSession('juri');
    if (sess?.judge_code && sess?.pin) {
      autoReconnectAttemptedRef.current = true;
      void signInJudgeWithCodePin(sess.judge_code, sess.pin, sess.arena || 'A', sess.position || 'AUTO');
    }
  }, [authReady, isJudgeCloudSynced, signInJudgeWithCodePin]);

  // Keep live public arena roster synced with the judge's active arena, seat (J1-J3), and real name
  // both after cloud reconnect and whenever the judge switches arena
  useEffect(() => {
    const trimmedName = (judgeName || '').trim();
    if (!trimmedName || trimmedName.toLowerCase() === 'juri' || trimmedName.startsWith('Juri (')) {
      return;
    }
    void dbService.reportActiveJudgeToRoster(selectedArena, judgePosition, trimmedName);
  }, [isJudgeCloudSynced, selectedArena, judgePosition, judgeName]);

  // Dedicated real-time document listener for active match on Judge console
  const activeMatchId = activeMatch?.id;
  useEffect(() => {
    if (!activeMatchId) return;
    const unsubDoc = dbService.watchMatchRealtime(activeMatchId);
    return () => unsubDoc();
  }, [activeMatchId]);

  // Subscribe to real-time database
  useEffect(() => {
    const handleSync = () => {
      const currentSettings = dbService.getSettings();
      setSettings(currentSettings);
      const validArenas = getActiveArenaCodes(currentSettings.arena_count);
      const effectiveArena = validArenas.includes(selectedArena) ? selectedArena : validArenas[0];
      if (effectiveArena !== selectedArena) {
        setSelectedArena(effectiveArena);
      }
      const current = dbService.getCurrentMatch(effectiveArena);
      setActiveMatch(current);
      setAthletesList(dbService.getAthletes());

      if (current) {
        // Strictly sync Video 1 / Video 2 from Operator (active_form)
        const operatorForm: 1 | 2 = current.active_form === 2 ? 2 : 1;
        if (prevActiveFormRef.current !== operatorForm) {
          prevActiveFormRef.current = operatorForm;
          setActiveFormTab(operatorForm);
          setConfirmOpen(false);
          if (operatorForm === 2) {
            setHasEvaluatedForm2(true);
          }
        }

        const existingForm1 = current.scores?.form1_scores?.[judgePosition];
        const existingForm2 = current.scores?.form2_scores?.[judgePosition];
        const existingSpeedKick = current.scores?.speed_kick_scores?.[judgePosition];

        // Keep per-form cloud submission status live-synced with Firestore
        setIsForm1Submitted(Boolean(existingForm1));
        setIsForm2Submitted(Boolean(existingForm2));
        setIsSpeedKickSubmitted(Boolean(existingSpeedKick));

        // If match or judge position changed, reset or load this judge's saved scores
        const matchContextKey = `${current.id}::${judgePosition}`;
        if (prevMatchContextRef.current !== matchContextKey) {
          prevMatchContextRef.current = matchContextKey;
          prevActiveFormRef.current = operatorForm;
          setActiveFormTab(operatorForm);
          setConfirmOpen(false);
          setSubmitNotice(null);

          if (existingForm1) {
            if (existingForm1.is_freestyle) {
              if (existingForm1.freestyle_technical) {
                setFsTech1({
                  jumpSideKick: existingForm1.freestyle_technical.jump_side_kick ?? 0.60,
                  multipleJumpKick: existingForm1.freestyle_technical.multiple_jump_kick ?? 0.60,
                  spinKickGradient: existingForm1.freestyle_technical.spin_kick_gradient ?? 0.60,
                  kyeorugiKicks: existingForm1.freestyle_technical.kyeorugi_kicks ?? 0.60,
                  acrobaticActions: existingForm1.freestyle_technical.acrobatic_actions ?? 0.60,
                  basicMovements: existingForm1.freestyle_technical.basic_movements ?? 0.60,
                });
              }
              if (existingForm1.freestyle_presentation) {
                setFsPres1({
                  creativity: existingForm1.freestyle_presentation.creativity ?? 0.60,
                  harmony: existingForm1.freestyle_presentation.harmony ?? 0.60,
                  expressionEnergy: existingForm1.freestyle_presentation.expression_energy ?? 0.60,
                  musicChoreography: existingForm1.freestyle_presentation.music_choreography ?? 0.60,
                });
              }
            } else {
              setAccuracy1(existingForm1.accuracy);
              setMinorCount1(existingForm1.minor_deductions);
              setMajorCount1(existingForm1.major_deductions);
              setSpeedPower1(existingForm1.speed_power);
              setRhythmTempo1(existingForm1.rhythm_tempo);
              setExpression1(existingForm1.expression_energy);
            }
            setGamjeomCount1(existingForm1.gamjeom_count);
            setHistory1([]);
          } else {
            setAccuracy1(4.00);
            setMinorCount1(0);
            setMajorCount1(0);
            setSpeedPower1(2.00);
            setRhythmTempo1(2.00);
            setExpression1(2.00);
            setGamjeomCount1(0);
            setHistory1([]);
            setFsTech1(DEFAULT_FS_TECH);
            setFsPres1(DEFAULT_FS_PRES);
          }

          if (existingForm2) {
            if (existingForm2.is_freestyle) {
              if (existingForm2.freestyle_technical) {
                setFsTech2({
                  jumpSideKick: existingForm2.freestyle_technical.jump_side_kick ?? 0.60,
                  multipleJumpKick: existingForm2.freestyle_technical.multiple_jump_kick ?? 0.60,
                  spinKickGradient: existingForm2.freestyle_technical.spin_kick_gradient ?? 0.60,
                  kyeorugiKicks: existingForm2.freestyle_technical.kyeorugi_kicks ?? 0.60,
                  acrobaticActions: existingForm2.freestyle_technical.acrobatic_actions ?? 0.60,
                  basicMovements: existingForm2.freestyle_technical.basic_movements ?? 0.60,
                });
              }
              if (existingForm2.freestyle_presentation) {
                setFsPres2({
                  creativity: existingForm2.freestyle_presentation.creativity ?? 0.60,
                  harmony: existingForm2.freestyle_presentation.harmony ?? 0.60,
                  expressionEnergy: existingForm2.freestyle_presentation.expression_energy ?? 0.60,
                  musicChoreography: existingForm2.freestyle_presentation.music_choreography ?? 0.60,
                });
              }
            } else {
              setAccuracy2(existingForm2.accuracy);
              setMinorCount2(existingForm2.minor_deductions);
              setMajorCount2(existingForm2.major_deductions);
              setSpeedPower2(existingForm2.speed_power);
              setRhythmTempo2(existingForm2.rhythm_tempo);
              setExpression2(existingForm2.expression_energy);
            }
            setGamjeomCount2(existingForm2.gamjeom_count);
            setHistory2([]);
            setHasEvaluatedForm2(true);
          } else {
            setAccuracy2(4.00);
            setMinorCount2(0);
            setMajorCount2(0);
            setSpeedPower2(2.00);
            setRhythmTempo2(2.00);
            setExpression2(2.00);
            setGamjeomCount2(0);
            setHistory2([]);
            setHasEvaluatedForm2(current.active_form === 2);
            setFsTech2(DEFAULT_FS_TECH);
            setFsPres2(DEFAULT_FS_PRES);
          }

          if (existingSpeedKick) {
            setPunches(existingSpeedKick.punches ?? 0);
            setBodyKicks(existingSpeedKick.body_kicks ?? 0);
            setHeadKicks(existingSpeedKick.head_kicks ?? 0);
            setSpinHeadKicks(existingSpeedKick.spin_head_kicks ?? 0);
            setSpeedKickHistory([]);
          } else {
            setPunches(0);
            setBodyKicks(0);
            setHeadKicks(0);
            setSpinHeadKicks(0);
            setSpeedKickHistory([]);
          }

          // Check draft recovery from localStorage only for unscored forms
          if (!existingForm1 || !existingForm2 || !existingSpeedKick) {
            try {
              const draftKey = `poomsae_draft_${current.id}_${judgePosition}`;
              const savedDraft = localStorage.getItem(draftKey);
              if (savedDraft) {
                const parsed = JSON.parse(savedDraft);
                if (!existingForm1 && parsed.form1) {
                  setAccuracy1(parsed.form1.accuracy ?? 4.00);
                  setMinorCount1(parsed.form1.minorCount ?? 0);
                  setMajorCount1(parsed.form1.majorCount ?? 0);
                  setSpeedPower1(parsed.form1.speedPower ?? 2.00);
                  setRhythmTempo1(parsed.form1.rhythmTempo ?? 2.00);
                  setExpression1(parsed.form1.expression ?? 2.00);
                  setGamjeomCount1(parsed.form1.gamjeomCount ?? 0);
                }
                if (!existingForm1 && parsed.fs1) {
                  if (parsed.fs1.tech) setFsTech1(parsed.fs1.tech);
                  if (parsed.fs1.pres) setFsPres1(parsed.fs1.pres);
                }
                if (!existingForm2 && parsed.form2) {
                  setAccuracy2(parsed.form2.accuracy ?? 4.00);
                  setMinorCount2(parsed.form2.minorCount ?? 0);
                  setMajorCount2(parsed.form2.majorCount ?? 0);
                  setSpeedPower2(parsed.form2.speedPower ?? 2.00);
                  setRhythmTempo2(parsed.form2.rhythmTempo ?? 2.00);
                  setExpression2(parsed.form2.expression ?? 2.00);
                  setGamjeomCount2(parsed.form2.gamjeomCount ?? 0);
                  setHasEvaluatedForm2(Boolean(parsed.hasEvaluatedForm2));
                }
                if (!existingForm2 && parsed.fs2) {
                  if (parsed.fs2.tech) setFsTech2(parsed.fs2.tech);
                  if (parsed.fs2.pres) setFsPres2(parsed.fs2.pres);
                }
                if (!existingSpeedKick && parsed.speedKick) {
                  setPunches(parsed.speedKick.punches ?? 0);
                  setBodyKicks(parsed.speedKick.bodyKicks ?? 0);
                  setHeadKicks(parsed.speedKick.headKicks ?? 0);
                  setSpinHeadKicks(parsed.speedKick.spinHeadKicks ?? 0);
                }
              }
            } catch (err) {
              console.warn('Gagal membaca draf lokal:', err);
            }
          }
        }
      } else {
        setIsForm1Submitted(false);
        setIsForm2Submitted(false);
        setIsSpeedKickSubmitted(false);
      }
    };

    handleSync();
    const unsub = dbService.subscribe(handleSync);
    return () => unsub();
  }, [selectedArena, judgePosition]);

  // Active form getters/setters
  const isForm1 = activeFormTab === 1;
  const accuracy = isForm1 ? accuracy1 : accuracy2;
  const setAccuracy = isForm1 ? setAccuracy1 : setAccuracy2;
  const minorCount = isForm1 ? minorCount1 : minorCount2;
  const setMinorCount = isForm1 ? setMinorCount1 : setMinorCount2;
  const majorCount = isForm1 ? majorCount1 : majorCount2;
  const setMajorCount = isForm1 ? setMajorCount1 : setMajorCount2;
  const speedPower = isForm1 ? speedPower1 : speedPower2;
  const setSpeedPower = isForm1 ? setSpeedPower1 : setSpeedPower2;
  const rhythmTempo = isForm1 ? rhythmTempo1 : rhythmTempo2;
  const setRhythmTempo = isForm1 ? setRhythmTempo1 : setRhythmTempo2;
  const expression = isForm1 ? expression1 : expression2;
  const setExpression = isForm1 ? setExpression1 : setExpression2;
  const gamjeomCount = isForm1 ? gamjeomCount1 : gamjeomCount2;
  const setGamjeomCount = isForm1 ? setGamjeomCount1 : setGamjeomCount2;
  const history = isForm1 ? history1 : history2;
  const setHistory = isForm1 ? setHistory1 : setHistory2;

  // Scoring rule constants from tournament settings
  const accuracyBase = settings.accuracy_base || 4.00;
  const presentationMax = settings.presentation_max || 6.00;
  const minorStep = settings.minor_deduction || 0.10;
  const majorStep = settings.major_deduction || 0.30;
  const gamjeomUnit = settings.gamjeom_penalty || 0.30;

  // Presentation total for active form
  const presentationTotal = Math.min(
    presentationMax,
    Math.round((speedPower + rhythmTempo + expression + Number.EPSILON) * 100) / 100
  );
  const gamjeomDeduction = Math.round((gamjeomCount * gamjeomUnit + Number.EPSILON) * 100) / 100;
  const totalScoreCurrentForm = Math.max(
    0,
    Math.min(10.00, Math.round((accuracy + presentationTotal - gamjeomDeduction + Number.EPSILON) * 1000) / 1000)
  );

  // 2-form combined average with strict presentation cap and 3-decimal precision
  const pres1 = Math.min(
    presentationMax,
    Math.round((speedPower1 + rhythmTempo1 + expression1 + Number.EPSILON) * 100) / 100
  );
  const gamjeom1Penalty = Math.round((gamjeomCount1 * gamjeomUnit + Number.EPSILON) * 100) / 100;
  const form1Score = Math.max(
    0,
    Math.min(10.00, Math.round((accuracy1 + pres1 - gamjeom1Penalty + Number.EPSILON) * 1000) / 1000)
  );

  const pres2 = Math.min(
    presentationMax,
    Math.round((speedPower2 + rhythmTempo2 + expression2 + Number.EPSILON) * 100) / 100
  );
  const gamjeom2Penalty = Math.round((gamjeomCount2 * gamjeomUnit + Number.EPSILON) * 100) / 100;
  const form2Score = Math.max(
    0,
    Math.min(10.00, Math.round((accuracy2 + pres2 - gamjeom2Penalty + Number.EPSILON) * 1000) / 1000)
  );

  // Freestyle active getters & handlers
  const fsTech = isForm1 ? fsTech1 : fsTech2;
  const setFsTech = isForm1 ? setFsTech1 : setFsTech2;
  const fsPres = isForm1 ? fsPres1 : fsPres2;
  const setFsPres = isForm1 ? setFsPres1 : setFsPres2;

  const handleUpdateFsTech = (key: keyof FreestyleTechValues, val: number) => {
    if (isSubmitted) return;
    setFsTech((prev) => ({ ...prev, [key]: val }));
  };

  const handleUpdateFsPres = (key: keyof FreestylePresValues, val: number) => {
    if (isSubmitted) return;
    setFsPres((prev) => ({ ...prev, [key]: val }));
  };

  const handleResetFsDefaults = () => {
    if (isSubmitted) return;
    setFsTech(DEFAULT_FS_TECH);
    setFsPres(DEFAULT_FS_PRES);
  };

  // Freestyle Active Form calculations
  const fsTechTotal = Math.min(
    6.00,
    Math.round(
      (fsTech.jumpSideKick +
        fsTech.multipleJumpKick +
        fsTech.spinKickGradient +
        fsTech.kyeorugiKicks +
        fsTech.acrobaticActions +
        fsTech.basicMovements +
        Number.EPSILON) * 100
    ) / 100
  );

  const fsPresTotal = Math.min(
    4.00,
    Math.round(
      (fsPres.creativity +
        fsPres.harmony +
        fsPres.expressionEnergy +
        fsPres.musicChoreography +
        Number.EPSILON) * 100
    ) / 100
  );

  const fsTotalScoreCurrentForm = Math.max(
    0,
    Math.min(
      10.00,
      Math.round((fsTechTotal + fsPresTotal - gamjeomDeduction + Number.EPSILON) * 1000) / 1000
    )
  );

  // Freestyle Form 1 & Form 2 scores
  const fsTech1Total = Math.min(
    6.00,
    Math.round(
      (fsTech1.jumpSideKick +
        fsTech1.multipleJumpKick +
        fsTech1.spinKickGradient +
        fsTech1.kyeorugiKicks +
        fsTech1.acrobaticActions +
        fsTech1.basicMovements +
        Number.EPSILON) * 100
    ) / 100
  );
  const fsPres1Total = Math.min(
    4.00,
    Math.round(
      (fsPres1.creativity +
        fsPres1.harmony +
        fsPres1.expressionEnergy +
        fsPres1.musicChoreography +
        Number.EPSILON) * 100
    ) / 100
  );
  const fsForm1Score = Math.max(
    0,
    Math.min(10.00, Math.round((fsTech1Total + fsPres1Total - gamjeom1Penalty + Number.EPSILON) * 1000) / 1000)
  );

  const fsTech2Total = Math.min(
    6.00,
    Math.round(
      (fsTech2.jumpSideKick +
        fsTech2.multipleJumpKick +
        fsTech2.spinKickGradient +
        fsTech2.kyeorugiKicks +
        fsTech2.acrobaticActions +
        fsTech2.basicMovements +
        Number.EPSILON) * 100
    ) / 100
  );
  const fsPres2Total = Math.min(
    4.00,
    Math.round(
      (fsPres2.creativity +
        fsPres2.harmony +
        fsPres2.expressionEnergy +
        fsPres2.musicChoreography +
        Number.EPSILON) * 100
    ) / 100
  );
  const fsForm2Score = Math.max(
    0,
    Math.min(10.00, Math.round((fsTech2Total + fsPres2Total - gamjeom2Penalty + Number.EPSILON) * 1000) / 1000)
  );

  const formsCount: 1 | 2 =
    mode === 'speed_kick' ? 1 : getRequiredFormsCount(activeMatch, activeAthlete);
  const effectiveForm1Score = poomsaeVariant === 'freestyle' ? fsForm1Score : form1Score;
  const effectiveForm2Score = poomsaeVariant === 'freestyle' ? fsForm2Score : form2Score;
  const effectiveTotalCurrent = poomsaeVariant === 'freestyle' ? fsTotalScoreCurrentForm : totalScoreCurrentForm;
  const effectiveFinalScoreResult =
    formsCount === 1
      ? effectiveForm1Score
      : Math.round(((effectiveForm1Score + effectiveForm2Score) / 2 + Number.EPSILON) * 1000) / 1000;
  
  const videoConfig = resolveJudgeVideoConfig(
    activeMatch?.id,
    activeAthlete,
    activeFormTab,
    formsCount,
    mode
  );
  const formUnitLabel = 'Gerakan';
  const finalScoreResult = effectiveFinalScoreResult;

  // Speed Kick calculation from settings
  const speedKickConfig = resolveSpeedKickPointConfig(settings);
  const punchPoint = speedKickConfig.punchPoint;
  const bodyPoint = speedKickConfig.bodyPoint;
  const headPoint = speedKickConfig.headPoint;
  const spinHeadPoint = speedKickConfig.spinHeadPoint;
  const speedKickSummary = calculateSpeedKickJudgePoints(
    {
      punches,
      body_kicks: bodyKicks,
      head_kicks: headKicks,
      spin_head_kicks: spinHeadKicks,
    },
    settings
  );
  const speedKickTotal = speedKickSummary.total_points;

  const computeAccuracyFromCounts = useCallback(
    (mCount: number, majCount: number) =>
      Math.max(
        0,
        Math.min(
          accuracyBase,
          Math.round((accuracyBase - mCount * minorStep - majCount * majorStep + Number.EPSILON) * 100) / 100
        )
      ),
    [accuracyBase, minorStep, majorStep]
  );

  // Deduction handlers (deterministic from counts so accuracy never drifts)
  const handleMinorDeduction = useCallback(() => {
    if (isSubmitted || accuracy <= 0) return;
    const nextMinor = minorCount + 1;
    setMinorCount(nextMinor);
    setAccuracy(computeAccuracyFromCounts(nextMinor, majorCount));
    setHistory(prev => [...prev, 'minor']);
  }, [accuracy, isSubmitted, minorCount, majorCount, computeAccuracyFromCounts, setAccuracy, setMinorCount, setHistory]);

  const handleMajorDeduction = useCallback(() => {
    if (isSubmitted || accuracy <= 0) return;
    const nextMajor = majorCount + 1;
    setMajorCount(nextMajor);
    setAccuracy(computeAccuracyFromCounts(minorCount, nextMajor));
    setHistory(prev => [...prev, 'major']);
  }, [accuracy, isSubmitted, minorCount, majorCount, computeAccuracyFromCounts, setAccuracy, setMajorCount, setHistory]);

  const handleCancelMinorDeduction = useCallback(() => {
    if (isSubmitted || minorCount <= 0) return;
    const nextMinor = Math.max(0, minorCount - 1);
    setMinorCount(nextMinor);
    setAccuracy(computeAccuracyFromCounts(nextMinor, majorCount));
    setHistory(prev => {
      const idx = prev.lastIndexOf('minor');
      if (idx === -1) return prev;
      return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  }, [isSubmitted, minorCount, majorCount, computeAccuracyFromCounts, setAccuracy, setMinorCount, setHistory]);

  const handleCancelMajorDeduction = useCallback(() => {
    if (isSubmitted || majorCount <= 0) return;
    const nextMajor = Math.max(0, majorCount - 1);
    setMajorCount(nextMajor);
    setAccuracy(computeAccuracyFromCounts(minorCount, nextMajor));
    setHistory(prev => {
      const idx = prev.lastIndexOf('major');
      if (idx === -1) return prev;
      return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  }, [isSubmitted, minorCount, majorCount, computeAccuracyFromCounts, setAccuracy, setMajorCount, setHistory]);

  const handleUndoDeduction = useCallback(() => {
    if (isSubmitted || history.length === 0) return;
    const last = history[history.length - 1];
    if (last === 'minor') {
      const nextMinor = Math.max(0, minorCount - 1);
      setMinorCount(nextMinor);
      setAccuracy(computeAccuracyFromCounts(nextMinor, majorCount));
    } else if (last === 'major') {
      const nextMajor = Math.max(0, majorCount - 1);
      setMajorCount(nextMajor);
      setAccuracy(computeAccuracyFromCounts(minorCount, nextMajor));
    }
    setHistory(prev => prev.slice(0, -1));
  }, [isSubmitted, history, minorCount, majorCount, computeAccuracyFromCounts, setAccuracy, setMinorCount, setMajorCount, setHistory]);

  const handleGamjeom = () => {
    if (isSubmitted) return;
    setGamjeomCount(prev => prev + 1);
  };

  const handleResetGamjeom = () => {
    if (isSubmitted) return;
    setGamjeomCount(0);
  };

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isSubmitted) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      const keyLower = e.key.toLowerCase();

      if (mode === 'speed_kick') {
        if (e.key === '1') {
          setPunches(prev => prev + 1);
          setSpeedKickHistory(prev => [...prev, 'punch']);
        } else if (e.key === '2') {
          setBodyKicks(prev => prev + 1);
          setSpeedKickHistory(prev => [...prev, 'body']);
        } else if (e.key === '3') {
          setHeadKicks(prev => prev + 1);
          setSpeedKickHistory(prev => [...prev, 'head']);
        } else if (e.key === '4') {
          setSpinHeadKicks(prev => prev + 1);
          setSpeedKickHistory(prev => [...prev, 'spin']);
        } else if (e.key === 'Backspace') {
          if (speedKickHistory.length > 0) {
            const last = speedKickHistory[speedKickHistory.length - 1];
            if (last === 'punch') setPunches(p => Math.max(0, p - 1));
            if (last === 'body') setBodyKicks(p => Math.max(0, p - 1));
            if (last === 'head') setHeadKicks(p => Math.max(0, p - 1));
            if (last === 'spin') setSpinHeadKicks(p => Math.max(0, p - 1));
            setSpeedKickHistory(p => p.slice(0, -1));
          }
        }
      } else {
        // Pembatalan deduksi (Shift+1 / A = Batal Minor, Shift+9 / S = Batal Mayor)
        if ((e.shiftKey && e.code === 'Digit1') || (!e.ctrlKey && !e.metaKey && keyLower === 'a')) {
          e.preventDefault();
          handleCancelMinorDeduction();
          return;
        }
        if ((e.shiftKey && (e.code === 'Digit9' || e.code === 'Digit2')) || (!e.ctrlKey && !e.metaKey && keyLower === 's')) {
          e.preventDefault();
          handleCancelMajorDeduction();
          return;
        }
        if ((keyLower === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'Backspace') {
          e.preventDefault();
          handleUndoDeduction();
          return;
        }
        // Tambah deduksi (1 / Q = Minor, 9 / P = Mayor)
        if (!e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === '1' || keyLower === 'q')) {
          handleMinorDeduction();
        } else if (!e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === '9' || keyLower === 'p')) {
          handleMajorDeduction();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    mode,
    speedKickHistory,
    history,
    isSubmitted,
    handleMinorDeduction,
    handleMajorDeduction,
    handleCancelMinorDeduction,
    handleCancelMajorDeduction,
    handleUndoDeduction,
  ]);

  // Auto-save draft to localStorage
  useEffect(() => {
    if (isSubmitted || !activeMatch) return;
    const timeout = setTimeout(() => {
      try {
        const draftKey = `poomsae_draft_${activeMatch.id}_${judgePosition}`;
        const draft = {
          poomsaeVariant,
          form1: { accuracy: accuracy1, minorCount: minorCount1, majorCount: majorCount1, speedPower: speedPower1, rhythmTempo: rhythmTempo1, expression: expression1, gamjeomCount: gamjeomCount1 },
          form2: { accuracy: accuracy2, minorCount: minorCount2, majorCount: majorCount2, speedPower: speedPower2, rhythmTempo: rhythmTempo2, expression: expression2, gamjeomCount: gamjeomCount2 },
          fs1: { tech: fsTech1, pres: fsPres1 },
          fs2: { tech: fsTech2, pres: fsPres2 },
          hasEvaluatedForm2,
          speedKick: { punches, bodyKicks, headKicks, spinHeadKicks },
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(draftKey, JSON.stringify(draft));
      } catch {}
    }, 500);
    return () => clearTimeout(timeout);
  }, [accuracy1, minorCount1, majorCount1, speedPower1, rhythmTempo1, expression1, gamjeomCount1,
      accuracy2, minorCount2, majorCount2, speedPower2, rhythmTempo2, expression2, gamjeomCount2,
      fsTech1, fsPres1, fsTech2, fsPres2, poomsaeVariant,
      punches, bodyKicks, headKicks, spinHeadKicks, hasEvaluatedForm2,
      isSubmitted, activeMatch, judgePosition]);

  // Submit Final Score to Database (Single Atomic Transaction)
  const handleSubmitScore = async () => {
    if (!activeMatch || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitNotice(null);

    try {
      // Ensure this tab's cloud judge session is active before submitting (e.g., if another tab signed out/in)
      if (!dbService.canWriteJudgeScoreToFirestore()) {
        const tabSess = getRoleSession('juri');
        if (tabSess?.judge_code && tabSess?.pin) {
          await signInJudgeWithCodePin(
            tabSess.judge_code,
            tabSess.pin,
            tabSess.arena || selectedArena,
            tabSess.position || judgePosition
          );
        }
      }

      const submittedAt = new Date().toISOString();
      let result;

      if (mode === 'poomsae') {
        // Strictly submit ONLY the active form tab so untouched Form 2 (default 10.00) is NEVER accidentally submitted
        const submitForm1 = formsCount === 1 || activeFormTab === 1;
        const submitForm2 = formsCount === 2 && activeFormTab === 2;

        let form1Payload;
        let form2Payload;

        if (poomsaeVariant === 'freestyle') {
          form1Payload = submitForm1
            ? {
                judge_id: judgePosition,
                judge_position: judgePosition,
                judge_name: judgeName,
                accuracy: fsTech1Total,
                minor_deductions: 0,
                major_deductions: 0,
                speed_power: 0,
                rhythm_tempo: 0,
                expression_energy: 0,
                presentation_total: fsPres1Total,
                gamjeom_count: gamjeomCount1,
                gamjeom_penalty: gamjeom1Penalty,
                total_score: fsForm1Score,
                submitted_at: submittedAt,
                is_freestyle: true,
                freestyle_technical: {
                  jump_side_kick: fsTech1.jumpSideKick,
                  multiple_jump_kick: fsTech1.multipleJumpKick,
                  spin_kick_gradient: fsTech1.spinKickGradient,
                  kyeorugi_kicks: fsTech1.kyeorugiKicks,
                  acrobatic_actions: fsTech1.acrobaticActions,
                  basic_movements: fsTech1.basicMovements,
                  technical_total: fsTech1Total,
                },
                freestyle_presentation: {
                  creativity: fsPres1.creativity,
                  harmony: fsPres1.harmony,
                  expression_energy: fsPres1.expressionEnergy,
                  music_choreography: fsPres1.musicChoreography,
                  presentation_total: fsPres1Total,
                },
              }
            : undefined;

          form2Payload = submitForm2
            ? {
                judge_id: judgePosition,
                judge_position: judgePosition,
                judge_name: judgeName,
                accuracy: fsTech2Total,
                minor_deductions: 0,
                major_deductions: 0,
                speed_power: 0,
                rhythm_tempo: 0,
                expression_energy: 0,
                presentation_total: fsPres2Total,
                gamjeom_count: gamjeomCount2,
                gamjeom_penalty: gamjeom2Penalty,
                total_score: fsForm2Score,
                submitted_at: submittedAt,
                is_freestyle: true,
                freestyle_technical: {
                  jump_side_kick: fsTech2.jumpSideKick,
                  multiple_jump_kick: fsTech2.multipleJumpKick,
                  spin_kick_gradient: fsTech2.spinKickGradient,
                  kyeorugi_kicks: fsTech2.kyeorugiKicks,
                  acrobatic_actions: fsTech2.acrobaticActions,
                  basic_movements: fsTech2.basicMovements,
                  technical_total: fsTech2Total,
                },
                freestyle_presentation: {
                  creativity: fsPres2.creativity,
                  harmony: fsPres2.harmony,
                  expression_energy: fsPres2.expressionEnergy,
                  music_choreography: fsPres2.musicChoreography,
                  presentation_total: fsPres2Total,
                },
              }
            : undefined;
        } else {
          form1Payload = submitForm1
            ? {
                judge_id: judgePosition,
                judge_position: judgePosition,
                judge_name: judgeName,
                accuracy: accuracy1,
                minor_deductions: minorCount1,
                major_deductions: majorCount1,
                speed_power: speedPower1,
                rhythm_tempo: rhythmTempo1,
                expression_energy: expression1,
                presentation_total: pres1,
                gamjeom_count: gamjeomCount1,
                gamjeom_penalty: gamjeom1Penalty,
                total_score: form1Score,
                submitted_at: submittedAt,
              }
            : undefined;

          form2Payload = submitForm2
            ? {
                judge_id: judgePosition,
                judge_position: judgePosition,
                judge_name: judgeName,
                accuracy: accuracy2,
                minor_deductions: minorCount2,
                major_deductions: majorCount2,
                speed_power: speedPower2,
                rhythm_tempo: rhythmTempo2,
                expression_energy: expression2,
                presentation_total: pres2,
                gamjeom_count: gamjeomCount2,
                gamjeom_penalty: gamjeom2Penalty,
                total_score: form2Score,
                submitted_at: submittedAt,
              }
            : undefined;
        }

        result = await dbService.submitJudgeScores(activeMatch.id, judgePosition, {
          form1: form1Payload,
          form2: form2Payload,
        });

        if (result && !result.syncedToCloud) {
          setSubmitNotice(
            result.error ||
              'Nilai belum masuk ke server cloud. Periksa login Kode Juri & koneksi internet lalu klik Kirim Ulang.'
          );
          setConfirmOpen(false);
          return;
        }

        if (form1Payload) setIsForm1Submitted(true);
        if (form2Payload) setIsForm2Submitted(true);
      } else {
        // Speed Kick Submit
        result = await dbService.submitSpeedKickScore(activeMatch.id, judgePosition, {
          judge_id: judgePosition,
          judge_position: judgePosition,
          judge_name: judgeName,
          punches,
          body_kicks: bodyKicks,
          head_kicks: headKicks,
          spin_head_kicks: spinHeadKicks,
          total_points: speedKickTotal,
          submitted_at: submittedAt,
        });

        if (result && !result.syncedToCloud) {
          setSubmitNotice(
            result.error ||
              'Nilai belum masuk ke server cloud. Periksa login Kode Juri & koneksi internet lalu klik Kirim Ulang.'
          );
          setConfirmOpen(false);
          return;
        }

        setIsSpeedKickSubmitted(true);
      }

      // Report this judge's real name to the arena roster so Media Projector displays it live
      void dbService.reportActiveJudgeToRoster(selectedArena, judgePosition, judgeName);

      // Clear draft from localStorage on successful cloud submit
      try {
        const draftKey = `poomsae_draft_${activeMatch.id}_${judgePosition}`;
        localStorage.removeItem(draftKey);
      } catch {}

      setConfirmOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    clearAllSessions();
    await signOutFirebase();
    router.push('/login');
  };

  const renderSubmitAction = () => {
    if (isSubmitted) {
      return (
        <div className="space-y-1">
          <div className="w-full h-9 px-3 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 font-black text-xs flex items-center justify-center gap-1.5">
            <CheckCircle className="h-4 w-4 shrink-0" />
            <span>NILAI TERKIRIM</span>
          </div>
          {submitNotice && (
            <p className="text-[10px] leading-tight text-amber-300 text-center">
              {submitNotice}
            </p>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-1">
        {submitNotice && (
          <div className="rounded-md bg-amber-500/20 border border-amber-400/50 px-2 py-1 text-[10px] leading-tight text-amber-200 text-center font-semibold">
            {submitNotice}
          </div>
        )}
        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogTrigger asChild>
            <button
              type="button"
              disabled={!activeMatch}
              className="w-full h-10 px-3 rounded-lg bg-[#C8102E] hover:bg-[#9B0C23] text-white font-black text-xs tracking-wide transition-all cursor-pointer active:scale-[0.98] flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              <span>{submitNotice ? 'KIRIM ULANG KE SERVER' : 'KIRIM NILAI RESMI'}</span>
            </button>
          </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi Kirim Nilai Resmi</DialogTitle>
            <DialogDescription className="text-xs">
              Apakah Anda yakin ingin mengirim nilai resmi ini ke sistem pusat? Nilai akan otomatis disiarkan ke operator dan layar proyektor.
            </DialogDescription>
          </DialogHeader>

          {/* Info when sending Form 1 first on a 2-form Prestasi match */}
          {mode === 'poomsae' && formsCount === 2 && activeFormTab === 1 && !isForm2Submitted && (
            <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />
              <div className="text-xs text-amber-800">
                <p className="font-bold">Mengirim Nilai {formUnitLabel} 1</p>
                <p>
                  {videoConfig.isSingleVideoTwoForms
                    ? 'Hanya nilai Gerakan 1 yang akan disimpan sekarang. Penilaian Gerakan 2 akan terbuka otomatis saat Operator mengalihkan ke Gerakan 2 (video tetap berjalan tanpa mengulang).'
                    : 'Hanya nilai Video 1 yang akan disimpan sekarang. Penilaian Video 2 akan terbuka otomatis saat Operator mengalihkan layar ke Video 2.'}
                </p>
              </div>
            </div>
          )}

          <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 text-center my-2">
            <span className="text-[10px] text-gray-500 font-bold uppercase">
              {mode === 'speed_kick'
                ? 'Total Poin Yang Akan Dikirim'
                : formsCount === 2
                  ? `Nilai ${formUnitLabel} ${activeFormTab} Yang Akan Dikirim`
                  : 'Nilai Yang Akan Dikirim'}
            </span>
            <div className="text-3xl md:text-4xl font-black font-mono tabular-nums text-[#C8102E] my-1">
              {mode === 'speed_kick'
                ? speedKickTotal.toFixed(1)
                : formatScore(activeFormTab === 2 ? effectiveForm2Score : effectiveForm1Score)}
            </div>
            {mode === 'poomsae' && (
              <div className="text-xs text-gray-500 mt-1 space-y-0.5 font-mono tabular-nums">
                <p>
                  Format:{' '}
                  <span className="font-bold text-gray-700">
                    {poomsaeVariant === 'freestyle' ? 'Freestyle WT (6.0 + 4.0)' : 'Recognized (Standar PBTI)'}
                  </span>
                </p>
                {poomsaeVariant === 'freestyle' ? (
                  <p>
                    Teknik:{' '}
                    <span className="font-bold text-gray-700">
                      {(activeFormTab === 2 ? fsTech2Total : fsTech1Total).toFixed(2)}
                    </span>{' '}
                    · Pres:{' '}
                    <span className="font-bold text-gray-700">
                      {(activeFormTab === 2 ? fsPres2Total : fsPres1Total).toFixed(2)}
                    </span>{' '}
                    · Gamjeom:{' '}
                    <span className="font-bold text-rose-600">
                      -{(activeFormTab === 2 ? gamjeom2Penalty : gamjeom1Penalty).toFixed(2)}
                    </span>
                  </p>
                ) : (
                  <p>
                    Akurasi:{' '}
                    <span className="font-bold text-gray-700">
                      {formatScore2(activeFormTab === 2 ? accuracy2 : accuracy1)}
                    </span>{' '}
                    · Pres:{' '}
                    <span className="font-bold text-gray-700">
                      {formatScore2(activeFormTab === 2 ? pres2 : pres1)}
                    </span>{' '}
                    · Gamjeom:{' '}
                    <span className="font-bold text-rose-600">
                      -{(activeFormTab === 2 ? gamjeom2Penalty : gamjeom1Penalty).toFixed(2)}
                    </span>
                  </p>
                )}
                {formsCount === 2 && activeFormTab === 2 && isForm1Submitted && (
                  <p className="pt-0.5">
                    Rata-rata 2 {formUnitLabel}:{' '}
                    <span className="font-bold text-[#C8102E]">{formatScore(finalScoreResult)}</span>
                  </p>
                )}
              </div>
            )}
            <p className="text-xs font-bold text-gray-800 mt-1">
              {activeAthlete?.name || activeMatch?.athlete?.name}
              {activeAthlete?.athlete2_name ? ` & ${activeAthlete.athlete2_name}` : ''}
            </p>
            <p className="text-[11px] text-gray-500">
              {activeMatch?.group_name || activeMatch?.category_name} · Lapangan {selectedArena}
            </p>
          </div>
          <DialogFooter className="gap-2">
            {judgePosition === 'cadangan' && (
            <Link
              href="/td"
              className="h-7 px-2.5 rounded-md bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px] inline-flex items-center gap-1 shadow-xs transition-colors shrink-0"
              title="Buka Portal Technical Delegate (Statistik, Rekap, Media, Video)"
            >
              <Award className="h-3.5 w-3.5" />
              <span>Portal TD</span>
            </Link>
          )}

          <Button
              variant="secondary"
              size="sm"
              disabled={isSubmitting}
              onClick={() => setConfirmOpen(false)}
            >
              Periksa Lagi
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={isSubmitting}
              onClick={() => void handleSubmitScore()}
              className="bg-[#C8102E] hover:bg-[#9B0C23]"
            >
              {isSubmitting ? 'Mengirim...' : 'Ya, Kirim Sekarang'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    );
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#F4F5F8] flex flex-col">
      {/* ============================================================ */}
      {/* 1. ULTRA-SLIM TOP BAR: Navigation, Arena, Judge Table, Mode */}
      {/* ============================================================ */}
      <header className="shrink-0 bg-white border-b border-slate-200 px-2.5 lg:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition-colors shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Beranda</span>
          </Link>

          <div className="flex items-center gap-1.5 min-w-0">
            <Shield className="h-3.5 w-3.5 text-[#C8102E] shrink-0" />
            <span className="font-black text-xs text-slate-900 truncate">
              {judgePosition === 'cadangan' ? 'Technical Delegate' : `Meja ${judgePosition}`} · {judgeName}
            </span>
          </div>

          <span className="text-slate-300 hidden sm:inline">|</span>

          <span className="text-[11px] font-black font-mono tabular-nums text-slate-700 shrink-0">
            PARTAI #{activeMatch?.match_number || '-'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Arena Selector */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
            {activeArenas.map((ar) => (
              <button
                key={ar}
                type="button"
                onClick={() => {
                  setSelectedArena(ar);
                  const sess = getRoleSession('juri');
                  if (sess) {
                    setRoleSession('juri', { ...sess, arena: ar });
                  }
                }}
                className={`px-2 h-6 rounded text-[11px] font-black transition-all cursor-pointer ${
                  selectedArena === ar
                    ? 'bg-[#C8102E] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                LAP {ar}
              </button>
            ))}
          </div>

          {/* Operator-Controlled Active Mode Indicator (Read-Only, no manual switch) */}
          {activeMatch && (
            <span
              className={`h-7 px-2.5 rounded-md border text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1 shrink-0 ${
                mode === 'speed_kick'
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : poomsaeVariant === 'freestyle'
                    ? 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-300'
                    : 'bg-red-50 text-[#C8102E] border-red-200'
              }`}
              title="Kategori penilaian mengikuti video yang dipilih Operator"
            >
              {mode === 'speed_kick' && <Zap className="h-3 w-3 text-amber-600 shrink-0" />}
              <span>{mode === 'speed_kick' ? 'Speed Kicking' : poomsaeVariant === 'freestyle' ? 'Freestyle' : 'Poomsae'}</span>
            </span>
          )}

          {!isJudgeCloudSynced && (
            <Link
              href="/login?role=juri"
              className="h-7 px-2 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold flex items-center gap-1 transition-colors shrink-0"
              title="Masuk dengan Kode Juri & PIN agar penilaian tersimpan ke database"
            >
              <Database className="h-3 w-3 text-amber-700" />
              <span className="hidden sm:inline">Login Kode Juri</span>
            </Link>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setMiniMediaOpen(true)}
            className="h-7 px-2.5 text-[11px] font-bold border-slate-300 text-slate-700 bg-white hover:bg-slate-50 flex items-center gap-1.5 shrink-0"
            title="Lihat Tampilan Media Live"
          >
            <Tv className="h-3.5 w-3.5 text-[#C8102E]" />
            <span className="hidden sm:inline">Tampilan Media</span>
          </Button>

          <button
            type="button"
            onClick={handleLogout}
            className="h-7 px-2 rounded-md text-slate-600 hover:text-[#C8102E] hover:bg-red-50 border border-slate-200 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            title="Keluar / Logout"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Keluar</span>
          </button>
        </div>
      </header>

      {/* ============================================================ */}
      {/* 2. SLIM ATHLETE & MATCH DATA STRIP (All Info Visible) */}
      {/* ============================================================ */}
      <section className="shrink-0 bg-white border-b border-slate-200 px-2.5 lg:px-4 py-1.5">
        {activeMatch ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h1 className="text-sm lg:text-base font-black text-slate-900 leading-tight truncate">
                {activeAthlete?.name || 'Atlet Terpilih'}
                {activeAthlete?.athlete2_name && (
                  <span className="text-[#C8102E] font-extrabold"> &amp; {activeAthlete.athlete2_name}</span>
                )}
              </h1>
              <span className="text-[11px] font-bold text-slate-600">
                {activeAthlete?.contingent}
                {activeAthlete?.dan_level ? ` · ${activeAthlete.dan_level}` : ''}
              </span>
              <span className="text-slate-300 hidden xl:inline">|</span>
              <span className="text-[11px] font-semibold text-slate-500 truncate">
                <span className="uppercase font-extrabold text-slate-700">{activeMatch.level}</span>
                {activeMatch.participation_type === 'pair' && (
                  <>
                    {' · '}
                    <span className="font-extrabold text-[#C8102E]">PAIR</span>
                  </>
                )}
                {' · '}
                <span className="text-slate-700 font-bold">
                  {activeMatch.group_name || activeMatch.category_name}
                </span>
                {' · '}
                <span>
                  Babak <strong className="uppercase text-[#C8102E]">{activeMatch.round}</strong>
                </span>
                {mode === 'poomsae' && (
                  <>
                    {' · '}
                    <span>
                      Gerakan 1:{' '}
                      <strong className="text-slate-800">
                        {(activeAthlete?.poomsae_1 || '').trim() || activeMatch.poomsae_1}
                      </strong>
                    </span>
                    {formsCount === 2 &&
                      ((activeAthlete?.poomsae_2 || '').trim() || activeMatch.poomsae_2) && (
                        <>
                          {' · '}
                          <span>
                            Gerakan 2:{' '}
                            <strong className="text-slate-800">
                              {(activeAthlete?.poomsae_2 || '').trim() || activeMatch.poomsae_2}
                            </strong>
                          </span>
                        </>
                      )}
                  </>
                )}
              </span>
            </div>

            {/* Operator-Controlled Form 1 / Form 2 Status (supports both 2 separate videos and 1 video with 2 movements) */}
            {formsCount === 2 && mode === 'poomsae' && (
              <div className="flex items-center gap-1.5 shrink-0">
                <div
                  className={`h-7 px-2.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1 ${
                    activeFormTab === 1
                      ? 'bg-[#C8102E] text-white border-[#C8102E] shadow-xs'
                      : 'bg-slate-50 text-slate-500 border-slate-200'
                  }`}
                  title={
                    videoConfig.isSingleVideoTwoForms
                      ? 'Gerakan yang dinilai dikendalikan oleh Operator (1 Video)'
                      : 'Video yang tampil ditentukan oleh Operator'
                  }
                >
                  <span>
                    {formUnitLabel} 1 ({(activeAthlete?.poomsae_1 || '').trim() || activeMatch.poomsae_1 || 'Form 1'})
                  </span>
                  {activeFormTab === 1 && <span className="text-[9px] uppercase opacity-90">• Aktif</span>}
                  {isForm1Submitted && <span>✓</span>}
                </div>
                <div
                  className={`h-7 px-2.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1 ${
                    activeFormTab === 2
                      ? 'bg-[#C8102E] text-white border-[#C8102E] shadow-xs'
                      : 'bg-slate-50 text-slate-500 border-slate-200'
                  }`}
                  title={
                    videoConfig.isSingleVideoTwoForms
                      ? 'Gerakan yang dinilai dikendalikan oleh Operator (1 Video)'
                      : 'Video yang tampil ditentukan oleh Operator'
                  }
                >
                  <span>
                    {formUnitLabel} 2 ({(activeAthlete?.poomsae_2 || '').trim() || activeMatch.poomsae_2 || 'Form 2'})
                  </span>
                  {activeFormTab === 2 && <span className="text-[9px] uppercase opacity-90">• Aktif</span>}
                  {isForm2Submitted && <span>✓</span>}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="py-0.5 flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold">
              Menunggu operator memilih atlet yang tampil di Lapangan {selectedArena}...
            </span>
            <span className="font-mono text-[11px] font-bold text-slate-400">LAPANGAN {selectedArena}</span>
          </div>
        )}
      </section>

      {/* ============================================================ */}
      {/* 3. MAXIMIZED FULL-HEIGHT VIDEO STAGE */}
      {/* ============================================================ */}
      <section className="flex-1 min-h-[58vh] sm:min-h-[62vh] lg:min-h-0 px-2 lg:px-3 pt-1.5 pb-1.5 flex flex-col">
        <div className="relative flex-1 w-full min-h-[58vh] sm:min-h-[62vh] lg:min-h-0 bg-black rounded-xl overflow-hidden border border-slate-800">
          {activeMatch && formsCount === 2 && mode === 'poomsae' && (
            <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-md bg-black/75 border border-white/20 text-white text-[11px] font-black tracking-wide uppercase backdrop-blur-xs">
              {formUnitLabel} {activeFormTab} ·{' '}
              {activeFormTab === 2
                ? (activeAthlete?.poomsae_2 || '').trim() || activeMatch.poomsae_2 || 'Form 2'
                : (activeAthlete?.poomsae_1 || '').trim() || activeMatch.poomsae_1 || 'Form 1'}
              {videoConfig.isSingleVideoTwoForms ? ' · 1 Video' : ''}
              {videoConfig.startSeconds ? ` · Mulai ${formatMinSecLabel(videoConfig.startSeconds)}` : ''}
            </div>
          )}
          {activeMatch && videoConfig.videoUrl ? (
            <iframe
              key={videoConfig.iframeKey}
              className="absolute inset-0 w-full h-full border-0"
              src={getYouTubeEmbedUrl(videoConfig.videoUrl, videoConfig.startSeconds) || ''}
              title={`Video Atlet ${activeAthlete?.name || ''} (${formUnitLabel} ${activeFormTab})`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 text-slate-400">
              <Video className="w-10 h-10 mb-2 opacity-40" />
              <p className="text-sm font-semibold text-slate-300">
                {activeMatch
                  ? `Tautan YouTube${mode === 'poomsae' && formsCount === 2 && !videoConfig.isSingleVideoTwoForms ? ` Video ${activeFormTab}` : ''} belum tersedia untuk atlet ini`
                  : `Menunggu operator memilih atlet di Lapangan ${selectedArena}...`}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* ============================================================ */}
      {/* 4. COMPACT SCORING CONTROLS DIRECTLY BELOW VIDEO */}
      {/* ============================================================ */}
      <section className="shrink-0 px-2 lg:px-3 pb-2 pt-0">
        {mode === 'poomsae' ? (
          <div className="space-y-1.5">
            {/* Format Bar & Toggle (Recognized vs Freestyle WT) - Automatically Locked to Match Category */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 bg-slate-100/90 px-2.5 py-1 rounded-lg border border-slate-200">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Format Penilaian:
                </span>
                <div className="flex items-center bg-white p-0.5 rounded-md border border-slate-300 shadow-2xs">
                  <button
                    type="button"
                    disabled={poomsaeVariant !== 'recognized'}
                    className={`px-2.5 h-6 rounded text-[10px] font-black transition-all ${
                      poomsaeVariant === 'recognized'
                        ? 'bg-[#C8102E] text-white shadow-xs cursor-default'
                        : 'text-slate-400 bg-slate-100 opacity-35 cursor-not-allowed select-none'
                    }`}
                    title={
                      poomsaeVariant === 'recognized'
                        ? 'Format Recognized aktif otomatis sesuai kategori atlet'
                        : 'Nonaktif: Kategori atlet saat ini bukan Recognized'
                    }
                  >
                    Recognized (Standar PBTI)
                  </button>
                  <button
                    type="button"
                    disabled={poomsaeVariant !== 'freestyle'}
                    className={`px-2.5 h-6 rounded text-[10px] font-black transition-all ${
                      poomsaeVariant === 'freestyle'
                        ? 'bg-[#C8102E] text-white shadow-xs cursor-default'
                        : 'text-slate-400 bg-slate-100 opacity-35 cursor-not-allowed select-none'
                    }`}
                    title={
                      poomsaeVariant === 'freestyle'
                        ? 'Format Freestyle aktif otomatis sesuai kategori atlet'
                        : 'Nonaktif: Kategori atlet saat ini bukan Freestyle'
                    }
                  >
                    Freestyle (WT 6.0 + 4.0)
                  </button>
                </div>
                <span className="text-[10px] font-bold text-slate-500 bg-slate-200/90 px-2 py-0.5 rounded flex items-center gap-1">
                  <Lock className="h-2.5 w-2.5 text-slate-600 shrink-0" />
                  <span>Otomatis Sesuai Kategori</span>
                </span>
              </div>

              <div className="flex items-center gap-2 text-[10px]">
                {matchIsFreestyle ? (
                  <span className="px-2 py-0.5 rounded bg-fuchsia-100 text-fuchsia-800 font-bold border border-fuchsia-300 flex items-center gap-1">
                    <span>✨</span>
                    <span>Kategori Terdeteksi: Freestyle (Aktif Otomatis)</span>
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-red-50 text-[#C8102E] font-bold border border-red-200 flex items-center gap-1">
                    <span>🥋</span>
                    <span>Kategori Terdeteksi: Recognized (Aktif Otomatis)</span>
                  </span>
                )}
                {poomsaeVariant === 'freestyle' ? (
                  <span className="text-slate-600 font-medium hidden md:inline">
                    Standar WT: 6 Elemen Teknik (Maks 6.00) + 4 Elemen Presentasi (Maks 4.00) · Gamjeom (-0.30)
                  </span>
                ) : (
                  <span className="text-slate-600 font-medium hidden md:inline">
                    Standar PBTI: Akurasi (4.00 - Deduksi) + Presentasi (Maks 6.00) · Gamjeom (-0.30)
                  </span>
                )}
              </div>
            </div>

            {poomsaeVariant === 'freestyle' ? (
              /* ============================================================ */
              /* FREESTYLE POOMSAE SCORING DECK (WT RULES) */
              /* ============================================================ */
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 divide-y md:divide-y-0 lg:divide-x divide-slate-200">
                {/* ZONE 1: 01. TEKNIK (MAKS 6.00) */}
                <div className="lg:col-span-5 p-2 flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                        01. Keterampilan Teknik
                      </span>
                      <span className="text-xl font-black font-mono tabular-nums text-slate-900 leading-none">
                        {fsTechTotal.toFixed(2)}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-400">
                        / 6.00
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isSubmitted}
                      onClick={handleResetFsDefaults}
                      className="h-6 px-2 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                      title="Reset semua elemen ke standar tengah (0.60)"
                    >
                      <Undo2 className="h-3 w-3" />
                      <span>Reset (0.60)</span>
                    </button>
                  </div>

                  {/* 6 Compulsory Technical Elements (5 Foot Tech + 1 Basic Movements) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2 gap-y-1">
                    <PresentationSlider
                      label="1. Lompat Tendangan Samping"
                      value={fsTech.jumpSideKick}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsTech('jumpSideKick', v)}
                    />
                    <PresentationSlider
                      label="2. Tendangan Lompat Depan"
                      value={fsTech.multipleJumpKick}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsTech('multipleJumpKick', v)}
                    />
                    <PresentationSlider
                      label="3. Derajat Putaran (540°/720°)"
                      value={fsTech.spinKickGradient}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsTech('spinKickGradient', v)}
                    />
                    <PresentationSlider
                      label="4. Rangkaian Tendangan Kyeorugi"
                      value={fsTech.kyeorugiKicks}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsTech('kyeorugiKicks', v)}
                    />
                    <PresentationSlider
                      label="5. Gerakan Akrobatik & Tendangan"
                      value={fsTech.acrobaticActions}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsTech('acrobaticActions', v)}
                    />
                    <PresentationSlider
                      label="6. Kuda-kuda & Gerakan Dasar"
                      value={fsTech.basicMovements}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsTech('basicMovements', v)}
                    />
                  </div>
                </div>

                {/* ZONE 2: 02. PRESENTASI (MAKS 4.00) */}
                <div className="lg:col-span-3 p-2 flex flex-col justify-between gap-1">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      02. Presentasi
                    </span>
                    <span className="text-xs font-black font-mono tabular-nums text-amber-600">
                      {fsPresTotal.toFixed(2)} <span className="text-[10px] text-slate-400 font-semibold">/ 4.00</span>
                    </span>
                  </div>

                  <div className="space-y-1">
                    <PresentationSlider
                      label="Kreativitas & Orisinalitas"
                      value={fsPres.creativity}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsPres('creativity', v)}
                    />
                    <PresentationSlider
                      label="Keselarasan & Sinkronisasi"
                      value={fsPres.harmony}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsPres('harmony', v)}
                    />
                    <PresentationSlider
                      label="Ekspresi Energi & Semangat"
                      value={fsPres.expressionEnergy}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsPres('expressionEnergy', v)}
                    />
                    <PresentationSlider
                      label="Musik & Ritme Koreografi"
                      value={fsPres.musicChoreography}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      disabled={isSubmitted}
                      onChange={(v) => handleUpdateFsPres('musicChoreography', v)}
                    />
                  </div>
                </div>

                {/* ZONE 3: 03. GAMJEOM */}
                <div className="lg:col-span-2 p-2 flex flex-col justify-between gap-1.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      03. Gamjeom
                    </span>
                    <span className="text-base font-black font-mono tabular-nums text-rose-600 leading-none">
                      -{(gamjeomCount * 0.30).toFixed(2)}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      disabled={isSubmitted}
                      onClick={handleGamjeom}
                      className="w-full h-11 px-2.5 rounded-lg bg-gradient-to-r from-purple-700 to-fuchsia-700 hover:from-purple-800 hover:to-fuchsia-800 text-white border border-purple-800/40 shadow-md shadow-purple-600/30 font-black text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <AlertTriangle className="h-4 w-4 text-yellow-300 shrink-0" />
                      <span>+ Gamjeom (-0.30)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitted || gamjeomCount === 0}
                      onClick={handleResetGamjeom}
                      className="w-full h-8 rounded-md text-[10px] font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      Reset ({gamjeomCount}x)
                    </button>
                  </div>
                </div>

                {/* ZONE 4: SKOR AKHIR & KIRIM NILAI */}
                <div className="lg:col-span-2 bg-slate-900 text-white p-2 flex flex-col justify-between gap-1.5">
                  <div>
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {formUnitLabel} {activeFormTab} (Freestyle)
                      </span>
                      <span className="text-2xl font-black font-mono tabular-nums text-white leading-none">
                        {formatScore(effectiveTotalCurrent)}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-300 font-mono tabular-nums mt-1 flex items-center justify-between">
                      <span className="text-slate-400">Tek {fsTechTotal.toFixed(2)} · Pr {fsPresTotal.toFixed(2)}</span>
                      {formsCount === 2 && (isForm1Submitted && (activeFormTab === 2 || isForm2Submitted)) && (
                        <span className="text-rose-300 font-bold">Avg {formatScore(finalScoreResult)}</span>
                      )}
                    </div>
                  </div>

                  {renderSubmitAction()}
                </div>
              </div>
            ) : (
              /* ============================================================ */
              /* RECOGNIZED POOMSAE SCORING DECK (STANDAR PBTI) */
              /* ============================================================ */
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 divide-y md:divide-y-0 lg:divide-x divide-slate-200">
                {/* ZONE 1: 01. AKURASI */}
                <div className="lg:col-span-5 p-2 flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                        01. Akurasi
                      </span>
                      <span className="text-xl font-black font-mono tabular-nums text-slate-900 leading-none">
                        {formatScore2(accuracy)}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums font-bold text-[#C8102E]">
                        -{(minorCount * 0.1 + majorCount * 0.3).toFixed(2)}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isSubmitted || history.length === 0}
                      onClick={handleUndoDeduction}
                      className="h-6 px-2 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                      title="Undo deduksi terakhir (Backspace / Ctrl+Z)"
                    >
                      <Undo2 className="h-3 w-3" />
                      <span>Undo [Bksp]</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {/* Minor Deduction + Cancel Minor */}
                    <div className="space-y-1">
                      <button
                        type="button"
                        disabled={isSubmitted}
                        onClick={handleMinorDeduction}
                        className="w-full h-11 px-2.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white border border-orange-600/40 shadow-md shadow-orange-500/25 flex items-center justify-between transition-all cursor-pointer active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <div className="text-left">
                          <div className="text-xs font-black tracking-tight leading-tight drop-shadow-xs">MINOR -0.10</div>
                          <div className="text-[9px] font-bold text-amber-100">[1] / [Q]</div>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-black bg-black/25 text-white ring-1 ring-white/40 px-2 py-0.5 rounded-md">
                          {minorCount}x
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isSubmitted || minorCount === 0}
                        onClick={handleCancelMinorDeduction}
                        className="w-full h-8 px-2 rounded-md bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-600/40 shadow-xs flex items-center justify-between transition-all cursor-pointer active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        <span className="text-[10px] font-black flex items-center gap-1">
                          <Undo2 className="h-3 w-3 shrink-0" />
                          <span>Batal Minor +0.10</span>
                        </span>
                        <span className="text-[9px] font-bold text-emerald-100 hidden sm:inline">[A / Shift+1]</span>
                      </button>
                    </div>

                    {/* Major Deduction + Cancel Major */}
                    <div className="space-y-1">
                      <button
                        type="button"
                        disabled={isSubmitted}
                        onClick={handleMajorDeduction}
                        className="w-full h-11 px-2.5 rounded-lg bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-700 hover:to-red-800 text-white border border-red-800/40 shadow-md shadow-rose-600/30 flex items-center justify-between transition-all cursor-pointer active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <div className="text-left">
                          <div className="text-xs font-black tracking-tight leading-tight drop-shadow-xs">MAYOR -0.30</div>
                          <div className="text-[9px] font-bold text-rose-100">[9] / [P]</div>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-black bg-black/25 text-white ring-1 ring-white/40 px-2 py-0.5 rounded-md">
                          {majorCount}x
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isSubmitted || majorCount === 0}
                        onClick={handleCancelMajorDeduction}
                        className="w-full h-8 px-2 rounded-md bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-600/40 shadow-xs flex items-center justify-between transition-all cursor-pointer active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        <span className="text-[10px] font-black flex items-center gap-1">
                          <Undo2 className="h-3 w-3 shrink-0" />
                          <span>Batal Mayor +0.30</span>
                        </span>
                        <span className="text-[9px] font-bold text-emerald-100 hidden sm:inline">[S / Shift+9]</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* ZONE 2: 02. PRESENTASI */}
                <div className="lg:col-span-3 p-2 flex flex-col justify-between gap-1">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      02. Presentasi
                    </span>
                    <span className="text-xs font-black font-mono tabular-nums text-amber-600">
                      {presentationTotal.toFixed(2)} <span className="text-[10px] text-slate-400 font-semibold">/ 6.00</span>
                    </span>
                  </div>

                  <div className="space-y-1">
                    <PresentationSlider
                      label="Kecepatan & Kekuatan"
                      value={speedPower}
                      disabled={isSubmitted}
                      onChange={setSpeedPower}
                    />

                    <PresentationSlider
                      label="Ritme & Tempo"
                      value={rhythmTempo}
                      disabled={isSubmitted}
                      onChange={setRhythmTempo}
                    />

                    <PresentationSlider
                      label="Ekspresi & Energi"
                      value={expression}
                      disabled={isSubmitted}
                      onChange={setExpression}
                    />
                  </div>
                </div>

                {/* ZONE 3: 03. GAMJEOM */}
                <div className="lg:col-span-2 p-2 flex flex-col justify-between gap-1.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      03. Gamjeom
                    </span>
                    <span className="text-base font-black font-mono tabular-nums text-rose-600 leading-none">
                      -{(gamjeomCount * 0.30).toFixed(2)}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      disabled={isSubmitted}
                      onClick={handleGamjeom}
                      className="w-full h-11 px-2.5 rounded-lg bg-gradient-to-r from-purple-700 to-fuchsia-700 hover:from-purple-800 hover:to-fuchsia-800 text-white border border-purple-800/40 shadow-md shadow-purple-600/30 font-black text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <AlertTriangle className="h-4 w-4 text-yellow-300 shrink-0" />
                      <span>+ Gamjeom (-0.30)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitted || gamjeomCount === 0}
                      onClick={handleResetGamjeom}
                      className="w-full h-8 rounded-md text-[10px] font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      Reset ({gamjeomCount}x)
                    </button>
                  </div>
                </div>

                {/* ZONE 4: SKOR AKHIR & KIRIM NILAI */}
                <div className="lg:col-span-2 bg-slate-900 text-white p-2 flex flex-col justify-between gap-1.5">
                  <div>
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {formUnitLabel} {activeFormTab}
                      </span>
                      <span className="text-2xl font-black font-mono tabular-nums text-white leading-none">
                        {formatScore(totalScoreCurrentForm)}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-300 font-mono tabular-nums mt-1 flex items-center justify-between">
                      <span className="text-slate-400">Ak {formatScore2(accuracy)} · Pr {formatScore2(presentationTotal)}</span>
                      {formsCount === 2 && (isForm1Submitted && (activeFormTab === 2 || isForm2Submitted)) && (
                        <span className="text-rose-300 font-bold">Avg {formatScore(finalScoreResult)}</span>
                      )}
                    </div>
                  </div>

                  {renderSubmitAction()}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* SPEED KICKING CONTROL DECK DIRECTLY BELOW VIDEO */
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            <div className="md:col-span-9 p-2 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5 text-amber-500" />
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-800">
                    Speed Kicking
                  </span>
                  <span className="text-[10px] text-slate-500 hidden sm:inline">
                    · [1] Pukulan · [2] Badan · [3] Kepala · [4] Putar · [Backspace] Undo
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isSubmitted || speedKickHistory.length === 0}
                  onClick={() => {
                    if (speedKickHistory.length > 0) {
                      const last = speedKickHistory[speedKickHistory.length - 1];
                      if (last === 'punch') setPunches(p => Math.max(0, p - 1));
                      if (last === 'body') setBodyKicks(p => Math.max(0, p - 1));
                      if (last === 'head') setHeadKicks(p => Math.max(0, p - 1));
                      if (last === 'spin') setSpinHeadKicks(p => Math.max(0, p - 1));
                      setSpeedKickHistory(p => p.slice(0, -1));
                    }
                  }}
                  className="h-6 px-2 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Undo2 className="h-3 w-3" />
                  <span>Undo [Bksp]</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={isSubmitted}
                  onClick={() => {
                    setPunches(p => p + 1);
                    setSpeedKickHistory(p => [...p, 'punch']);
                  }}
                  className="h-16 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg px-2.5 py-1.5 flex items-center justify-between cursor-pointer active:scale-[0.98] disabled:opacity-45"
                >
                  <div className="text-left">
                    <div className="text-[10px] font-black text-emerald-700">+{punchPoint.toFixed(1)} PTS [1]</div>
                    <div className="text-[11px] font-black text-emerald-900 uppercase">Pukulan</div>
                  </div>
                  <span className="text-2xl font-black font-mono tabular-nums text-emerald-950 leading-none">{punches}</span>
                </button>

                <button
                  type="button"
                  disabled={isSubmitted}
                  onClick={() => {
                    setBodyKicks(p => p + 1);
                    setSpeedKickHistory(p => [...p, 'body']);
                  }}
                  className="h-16 bg-blue-50 hover:bg-blue-100 border border-blue-300 rounded-lg px-2.5 py-1.5 flex items-center justify-between cursor-pointer active:scale-[0.98] disabled:opacity-45"
                >
                  <div className="text-left">
                    <div className="text-[10px] font-black text-blue-700">+{bodyPoint.toFixed(1)} PTS [2]</div>
                    <div className="text-[11px] font-black text-blue-900 uppercase">Badan</div>
                  </div>
                  <span className="text-2xl font-black font-mono tabular-nums text-blue-950 leading-none">{bodyKicks}</span>
                </button>

                <button
                  type="button"
                  disabled={isSubmitted}
                  onClick={() => {
                    setHeadKicks(p => p + 1);
                    setSpeedKickHistory(p => [...p, 'head']);
                  }}
                  className="h-16 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg px-2.5 py-1.5 flex items-center justify-between cursor-pointer active:scale-[0.98] disabled:opacity-45"
                >
                  <div className="text-left">
                    <div className="text-[10px] font-black text-amber-700">+{headPoint.toFixed(1)} PTS [3]</div>
                    <div className="text-[11px] font-black text-amber-900 uppercase">Kepala</div>
                  </div>
                  <span className="text-2xl font-black font-mono tabular-nums text-amber-950 leading-none">{headKicks}</span>
                </button>

                <button
                  type="button"
                  disabled={isSubmitted}
                  onClick={() => {
                    setSpinHeadKicks(p => p + 1);
                    setSpeedKickHistory(p => [...p, 'spin']);
                  }}
                  className="h-16 bg-red-50 hover:bg-red-100 border border-red-300 rounded-lg px-2.5 py-1.5 flex items-center justify-between cursor-pointer active:scale-[0.98] disabled:opacity-45"
                >
                  <div className="text-left">
                    <div className="text-[10px] font-black text-[#C8102E]">+{spinHeadPoint.toFixed(1)} PTS [4]</div>
                    <div className="text-[11px] font-black text-red-900 uppercase">Putar</div>
                  </div>
                  <span className="text-2xl font-black font-mono tabular-nums text-red-950 leading-none">{spinHeadKicks}</span>
                </button>
              </div>
            </div>

            <div className="md:col-span-3 bg-slate-900 text-white p-2 flex flex-col justify-between gap-1.5">
              <div className="flex items-baseline justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Poin</div>
                  <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                    {speedKickSummary.total_strikes} serangan
                  </div>
                </div>
                <div className="text-2xl font-black font-mono tabular-nums text-white leading-none">
                  {speedKickTotal.toFixed(1)}
                  <span className="text-[11px] font-normal text-slate-400 ml-1">Pts</span>
                </div>
              </div>

              {renderSubmitAction()}
            </div>
          </div>
        )}
      </section>

      <Dialog open={miniMediaOpen} onOpenChange={setMiniMediaOpen}>
        <DialogContent className="max-w-md bg-black text-white p-4 rounded-2xl border border-neutral-800">
          <DialogHeader>
            <DialogTitle className="text-white text-xs font-bold uppercase">
              Tampilan Media · Lapangan {selectedArena}
            </DialogTitle>
          </DialogHeader>
          <div className="w-full h-72">
            <MiniMediaPreview
              selectedArena={selectedArena}
              currentMatch={activeMatch}
              activeAthlete={activeAthlete}
              settings={settings}
              arenaRoster={dbService.getArenaRoster(selectedArena)}
              judgesList={dbService.getJudges()}
              hasCloudJudgesData={dbService.hasCloudJudges()}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
