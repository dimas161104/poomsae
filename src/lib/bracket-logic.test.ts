import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPrestasiTwoVideoTarget,
  getRequiredFormsCount,
  resolveJudgeScoringMode,
  resolveJudgeVideoConfig,
  computeMediaMovementSummary,
  calculateMatchFinalScore,
  processCutoffAndGenerateFinals,
  resolveAthletePoomsaeNames,
  normalizePemulaPoolCode,
  groupPemulaByClass,
  buildManualPemulaDrawingPayload,
  buildExcelPemulaDrawings,
  evaluatePemulaPoolStandings,
  resolveSpeedKickPointConfig,
  mergeTournamentSettingsWithDefaults,
  calculateSpeedKickJudgePoints,
  isFreestyleMatch,
  normalizeJudgeScoreDetail,
} from './bracket-logic';
import {
  parseYouTubeTimestampSeconds,
  splitSecondsToMinSec,
  combineMinSecToSeconds,
  formatMinSecLabel,
  getYouTubeEmbedUrl,
} from './utils';
import type { Athlete, Match, ScoreDetail, TournamentSettings } from '../types/database';

const BASE_SETTINGS: TournamentSettings = {
  id: 'default',
  name: 'Test Championship',
  arena_count: 2,
  arena_names: ['Lapangan A', 'Lapangan B'],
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
  updated_at: '2026-01-01T00:00:00.000Z',
};

function makeScore(
  pos: string,
  accuracy: number,
  speedPower: number,
  rhythmTempo: number,
  expressionEnergy: number
): ScoreDetail {
  const presentationTotal = Math.round((speedPower + rhythmTempo + expressionEnergy) * 100) / 100;
  return {
    judge_id: `judge-${pos}`,
    judge_position: pos,
    judge_name: `Wasit ${pos}`,
    accuracy,
    minor_deductions: 0,
    major_deductions: 0,
    speed_power: speedPower,
    rhythm_tempo: rhythmTempo,
    expression_energy: expressionEnergy,
    presentation_total: presentationTotal,
    gamjeom_count: 0,
    gamjeom_penalty: 0,
    total_score: Math.round((accuracy + presentationTotal) * 1000) / 1000,
    submitted_at: '2026-01-01T00:00:00.000Z',
  };
}

test('ALL Prestasi level Poomsae age groups & styles require 2 videos', () => {
  const cases = [
    { level: 'prestasi', category_type: 'prestasi', age_group: 'Pra-Cadet', category_name: 'Recognized Individu Pra-Cadet Putra' },
    { level: 'prestasi', category_type: 'prestasi', age_group: 'Cadet', category_name: 'Recognized Individu Cadet Putri' },
    { level: 'prestasi', category_type: 'prestasi', age_group: 'Junior', category_name: 'Freestyle Individu Junior Putra' },
    { level: 'prestasi', category_type: 'prestasi', age_group: 'Senior', category_name: 'Recognized Pair Senior' },
    { level: 'prestasi', category_type: 'prestasi', age_group: 'Master', category_name: 'Freestyle Pair Master' },
    // Even legacy match saved with forms_count: 1 and no youtube_url_2
    { level: 'prestasi', category_type: 'prestasi', forms_count: 1, youtube_url_2: '' },
  ];

  for (const c of cases) {
    assert.equal(isPrestasiTwoVideoTarget(c), true, `Expected 2 videos for ${JSON.stringify(c)}`);
    assert.equal(getRequiredFormsCount(c), 2);
  }
});

test('Pemula / Festival defaults to 1 video unless explicit youtube_url_2 is set', () => {
  assert.equal(
    isPrestasiTwoVideoTarget({ level: 'pemula', category_type: 'festival', forms_count: 1 }),
    false
  );
  assert.equal(
    getRequiredFormsCount({ level: 'pemula', category_type: 'festival', forms_count: 1 }),
    1
  );
  assert.equal(
    isPrestasiTwoVideoTarget({
      level: 'pemula',
      category_type: 'festival',
      youtube_url_2: 'https://youtu.be/example2',
    }),
    true
  );
  // Operator activating Gerakan 2 on a 1-video Pemula match switches it to 2 forms
  assert.equal(
    getRequiredFormsCount({
      level: 'pemula',
      category_type: 'festival',
      active_form: 2,
    }),
    2
  );
});

test('Speed Kicking always uses 1 video even if level is prestasi or youtube_url_2 exists', () => {
  assert.equal(
    isPrestasiTwoVideoTarget({
      level: 'prestasi',
      category_type: 'speed_kick',
      forms_count: 2,
      youtube_url_2: 'https://youtu.be/example2',
    }),
    false
  );
  assert.equal(
    getRequiredFormsCount({
      level: 'prestasi',
      category_type: 'speed_kick',
    }),
    1
  );
});

test('calculateMatchFinalScore averages Video 1 and Video 2 across 3 judges accurately', () => {
  const match: Match = {
    id: 'm-prestasi-cadet',
    match_number: 101,
    arena_code: 'A',
    athlete_id: 'ath-cadet',
    category_name: 'Recognized Individu Cadet Putra',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    round: 'penyisihan',
    forms_count: 2,
    poomsae_1: 'Koryo',
    poomsae_2: 'Taegeuk 8 Jang',
    active_form: 2,
    status: 'aktif',
    is_current: true,
    operator_notes: null,
    final_score: null,
    scores: {
      form1_scores: {
        J1: makeScore('J1', 3.4, 1.5, 1.5, 1.4), // 7.8
        J2: makeScore('J2', 3.5, 1.5, 1.5, 1.5), // 8.0
        J3: makeScore('J3', 3.6, 1.6, 1.5, 1.5), // 8.2
      },
      form2_scores: {
        J1: makeScore('J1', 3.6, 1.6, 1.6, 1.6), // 8.4
        J2: makeScore('J2', 3.7, 1.7, 1.6, 1.6), // 8.6
        J3: makeScore('J3', 3.8, 1.7, 1.7, 1.6), // 8.8
      },
    },
    started_at: null,
    completed_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };

  const res = calculateMatchFinalScore(match, BASE_SETTINGS, ['J1', 'J2', 'J3']);
  assert.equal(res.form1Score, 8.0);
  assert.equal(res.form2Score, 8.6);
  assert.equal(res.finalScore, 8.3);
});

test('processCutoffAndGenerateFinals creates Prestasi finals with forms_count=2', () => {
  const prelimMatches: Match[] = Array.from({ length: 10 }, (_, idx) => ({
    id: `m-pre-${idx + 1}`,
    match_number: 100 + idx + 1,
    arena_code: 'A',
    athlete_id: `ath-${idx + 1}`,
    category_name: 'Freestyle Individu Junior Putra',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    round: 'penyisihan',
    forms_count: 1, // legacy 1-form value should still upgrade to 2 in finals
    poomsae_1: 'Freestyle Video 1',
    active_form: 1,
    status: 'selesai',
    is_current: false,
    operator_notes: null,
    final_score: 7.0 + idx * 0.1,
    scores: { form1_scores: {}, form2_scores: {} },
    started_at: null,
    completed_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }));

  const { advancedMatches } = processCutoffAndGenerateFinals(prelimMatches, BASE_SETTINGS, 200);
  assert.equal(advancedMatches.length, 8);
  for (const m of advancedMatches) {
    assert.equal(m.forms_count, 2);
    assert.equal(m.poomsae_2, 'Freestyle Video 2');
  }
});

test('resolveJudgeScoringMode automatically follows Operator active match (Speed Kicking vs Poomsae)', () => {
  assert.equal(resolveJudgeScoringMode(null), 'poomsae');
  assert.equal(
    resolveJudgeScoringMode({ category_type: 'speed_kick', category_name: 'Speed Kicking Cadet Putra' }),
    'speed_kick'
  );
  assert.equal(
    resolveJudgeScoringMode({ category_type: 'prestasi', category_name: 'Recognized Individu Senior Putra' }),
    'poomsae'
  );
  assert.equal(
    resolveJudgeScoringMode({ category_type: 'festival', category_name: 'Pemula Pra-Cadet Putri' }),
    'poomsae'
  );
  // Fallback when match.category_type is missing but liveAthlete is speed_kick
  assert.equal(
    resolveJudgeScoringMode(
      { category_type: undefined, category_name: 'Pool 1' },
      { category_type: 'speed_kick' }
    ),
    'speed_kick'
  );
  // Fallback for legacy Speed Kicking match identified via text
  assert.equal(
    resolveJudgeScoringMode({ category_type: '', poomsae_1: 'Speed Kicking 60 Detik' }),
    'speed_kick'
  );
});

test('resolveJudgeVideoConfig keeps single video playing seamlessly across Gerakan 1 & 2', () => {
  const singleVideoAthlete = {
    youtube_url: 'https://youtu.be/combined-2-forms',
    youtube_url_2: '',
  };

  const form1 = resolveJudgeVideoConfig('match-1', singleVideoAthlete, 1, 2, 'poomsae');
  const form2 = resolveJudgeVideoConfig('match-1', singleVideoAthlete, 2, 2, 'poomsae');

  assert.equal(form1.videoUrl, 'https://youtu.be/combined-2-forms');
  assert.equal(form2.videoUrl, 'https://youtu.be/combined-2-forms');
  assert.equal(form1.isSingleVideoTwoForms, true);
  assert.equal(form2.isSingleVideoTwoForms, true);
  assert.equal(form1.hasSeparateSecondVideo, false);
  // Crucial: identical iframeKey guarantees YouTube player does NOT reload when Operator switches Form 1 -> Form 2
  assert.equal(form1.iframeKey, form2.iframeKey);

  // Different match MUST produce a different iframeKey
  const nextMatch = resolveJudgeVideoConfig('match-2', singleVideoAthlete, 1, 2, 'poomsae');
  assert.notEqual(form1.iframeKey, nextMatch.iframeKey);

  // Identical url1 & url2 should also be treated as single-video 2-forms
  const duplicateUrlAthlete = {
    youtube_url: 'https://youtu.be/same-link',
    youtube_url_2: 'https://youtu.be/same-link',
  };
  const dup1 = resolveJudgeVideoConfig('match-3', duplicateUrlAthlete, 1, 2, 'poomsae');
  const dup2 = resolveJudgeVideoConfig('match-3', duplicateUrlAthlete, 2, 2, 'poomsae');
  assert.equal(dup1.isSingleVideoTwoForms, true);
  assert.equal(dup1.iframeKey, dup2.iframeKey);
});

test('resolveJudgeVideoConfig switches video and iframeKey when athlete has 2 separate videos', () => {
  const twoVideoAthlete = {
    youtube_url: 'https://youtu.be/video-form-1',
    youtube_url_2: 'https://youtu.be/video-form-2',
  };

  const form1 = resolveJudgeVideoConfig('match-10', twoVideoAthlete, 1, 2, 'poomsae');
  const form2 = resolveJudgeVideoConfig('match-10', twoVideoAthlete, 2, 2, 'poomsae');

  assert.equal(form1.videoUrl, 'https://youtu.be/video-form-1');
  assert.equal(form2.videoUrl, 'https://youtu.be/video-form-2');
  assert.equal(form1.isSingleVideoTwoForms, false);
  assert.equal(form1.hasSeparateSecondVideo, true);
  assert.notEqual(form1.iframeKey, form2.iframeKey);
});

test('computeMediaMovementSummary keeps Gerakan 1 score visible during Gerakan 2 and reveals all 3 scores when done', () => {
  const baseMatch: Match = {
    id: 'm-media-2g',
    match_number: 105,
    arena_code: 'A',
    athlete_id: 'ath-1',
    category_name: 'Recognized Individu Cadet Putra',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    round: 'final',
    forms_count: 2,
    poomsae_1: 'Koryo',
    poomsae_2: 'Taegeuk 8 Jang',
    active_form: 1,
    status: 'aktif',
    is_current: true,
    operator_notes: null,
    final_score: null,
    scores: {
      form1_scores: {
        J1: makeScore('J1', 3.4, 1.5, 1.5, 1.4), // 7.8
        J2: makeScore('J2', 3.5, 1.5, 1.5, 1.5), // 8.0
        J3: makeScore('J3', 3.6, 1.6, 1.5, 1.5), // 8.2
      },
      form2_scores: {},
    },
    started_at: null,
    completed_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };

  // Stage 0: No active match & pending matches display '0.00'
  const emptySummary = computeMediaMovementSummary(null, BASE_SETTINGS, ['J1', 'J2', 'J3'], 1, false, false);
  assert.equal(emptySummary.mainScoreDisplay, '0.00');
  const pendingSkSummary = computeMediaMovementSummary(
    { ...baseMatch, category_type: 'speed_kick', scores: { form1_scores: {}, form2_scores: {}, speed_kick_scores: {} } },
    BASE_SETTINGS,
    ['J1', 'J2', 'J3'],
    1,
    false,
    true
  );
  assert.equal(pendingSkSummary.mainScoreDisplay, '0.00');

  // Stage 1: Gerakan 1 complete -> shows 8.000
  const stage1 = computeMediaMovementSummary(baseMatch, BASE_SETTINGS, ['J1', 'J2', 'J3'], 1, true, false);
  assert.equal(stage1.form1Score, 8.0);
  assert.equal(stage1.form2Score, null);
  assert.equal(stage1.finalScore, null);
  assert.equal(stage1.mainScoreDisplay, '8.000');

  // Stage 2: Operator switches to Gerakan 2 while only 1 judge submitted Gerakan 2 -> Gerakan 1 score (8.0) is STILL retained!
  const f1Scores = baseMatch.scores!.form1_scores;
  const matchG2Pending: Match = {
    ...baseMatch,
    active_form: 2,
    scores: {
      form1_scores: f1Scores,
      form2_scores: {
        J1: makeScore('J1', 3.6, 1.6, 1.6, 1.6), // 8.4
      },
    },
  };
  const stage2 = computeMediaMovementSummary(matchG2Pending, BASE_SETTINGS, ['J1', 'J2', 'J3'], 2, true, false);
  assert.equal(stage2.form1Score, 8.0);
  assert.equal(stage2.form2Score, null);
  assert.equal(stage2.finalScore, null);
  assert.equal(stage2.form2SubmittedCount, 1);
  assert.equal(stage2.mainScoreDisplay, '0.00');
  assert.equal(stage2.isMainScoreReady, false);

  // Stage 3: All 3 judges submit Gerakan 2 -> Gerakan 1 = 8.000, Gerakan 2 = 8.600, Final = 8.300
  const matchG2Done: Match = {
    ...matchG2Pending,
    scores: {
      form1_scores: f1Scores,
      form2_scores: {
        J1: makeScore('J1', 3.6, 1.6, 1.6, 1.6), // 8.4
        J2: makeScore('J2', 3.7, 1.7, 1.6, 1.6), // 8.6
        J3: makeScore('J3', 3.8, 1.7, 1.7, 1.6), // 8.8
      },
    },
  };
  const stage3 = computeMediaMovementSummary(matchG2Done, BASE_SETTINGS, ['J1', 'J2', 'J3'], 2, true, false);
  assert.equal(stage3.form1Score, 8.0);
  assert.equal(stage3.form2Score, 8.6);
  assert.equal(stage3.finalScore, 8.3);
  assert.equal(stage3.mainScoreDisplay, '8.300');
  assert.equal(stage3.isMainScoreReady, true);
});

test('YouTube timestamp helpers parse, convert MM:SS, and build embed URL with start seconds', () => {
  assert.equal(parseYouTubeTimestampSeconds('https://youtu.be/dQw4w9WgXcQ?t=1m25s'), 85);
  assert.equal(parseYouTubeTimestampSeconds('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90'), 90);
  assert.equal(parseYouTubeTimestampSeconds('https://www.youtube.com/watch?v=dQw4w9WgXcQ?start=45s'), 45);
  assert.equal(parseYouTubeTimestampSeconds('https://youtu.be/dQw4w9WgXcQ'), null);

  assert.deepEqual(splitSecondsToMinSec(85), { minutes: 1, seconds: 25 });
  assert.equal(combineMinSecToSeconds('1', '25'), 85);
  assert.equal(combineMinSecToSeconds('0', '0'), null);
  assert.equal(formatMinSecLabel(85), '01:25');
  assert.equal(formatMinSecLabel(null), null);

  assert.equal(
    getYouTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ', 85),
    'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&enablejsapi=1&rel=0&start=85'
  );
  assert.equal(
    getYouTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ', null),
    'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&enablejsapi=1&rel=0'
  );
});

test('resolveJudgeVideoConfig seeks single video at form2_start_seconds when configured on Gerakan 2', () => {
  const singleVideoTimed = {
    youtube_url: 'https://youtu.be/dQw4w9WgXcQ',
    youtube_url_2: '',
    form2_start_seconds: 85,
  };

  const f1 = resolveJudgeVideoConfig('match-timed', singleVideoTimed, 1, 2, 'poomsae');
  const f2 = resolveJudgeVideoConfig('match-timed', singleVideoTimed, 2, 2, 'poomsae');

  assert.equal(f1.isSingleVideoTwoForms, true);
  assert.equal(f1.startSeconds, null);
  assert.equal(f2.isSingleVideoTwoForms, true);
  assert.equal(f2.startSeconds, 85);
  // Because a jump timestamp is configured, Gerakan 2 MUST trigger a fresh iframe seek at start=85
  assert.notEqual(f1.iframeKey, f2.iframeKey);
  assert.equal(
    getYouTubeEmbedUrl(f2.videoUrl, f2.startSeconds),
    'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&enablejsapi=1&rel=0&start=85'
  );
});

test('resolveAthletePoomsaeNames uses 1 Taegeuk for Pemula and 2 Taegeuks for Prestasi', () => {
  const pemulaCustom = resolveAthletePoomsaeNames({
    category_type: 'festival',
    category_name: 'Poomsae Recognized Cadet Putra Pemula Individu',
    level: 'pemula',
    poomsae_1: 'Taegeuk 4 Jang',
    poomsae_2: 'Should Be Ignored',
  });
  assert.deepEqual(pemulaCustom, {
    poomsae_1: 'Taegeuk 4 Jang',
    poomsae_2: undefined,
  });

  const pemulaDefault = resolveAthletePoomsaeNames({
    category_type: 'festival',
    level: 'pemula',
  });
  assert.deepEqual(pemulaDefault, {
    poomsae_1: 'Taegeuk 1 Jang',
    poomsae_2: undefined,
  });

  const prestasiCustom = resolveAthletePoomsaeNames({
    category_type: 'prestasi',
    category_name: 'Poomsae Recognized Junior Putra Prestasi Individu',
    level: 'prestasi',
    poomsae_1: 'Taebaek',
    poomsae_2: 'Pyongwon',
  });
  assert.deepEqual(prestasiCustom, {
    poomsae_1: 'Taebaek',
    poomsae_2: 'Pyongwon',
  });

  const prestasiDefault = resolveAthletePoomsaeNames({
    category_type: 'prestasi',
    category_name: 'Poomsae Recognized Senior Putri Prestasi Individu',
    level: 'prestasi',
  });
  assert.deepEqual(prestasiDefault, {
    poomsae_1: 'Koryo',
    poomsae_2: 'Taegeuk 8 Jang',
  });
});

function makePemulaAthlete(id: string, name: string): Athlete {
  return {
    id,
    name,
    athlete2_name: null,
    initials: name.slice(0, 2).toUpperCase(),
    category_id: 'cat-poomsae-festival',
    category_name: 'Poomsae Recognized Cadet Putra Pemula Individu',
    category_type: 'festival',
    level: 'pemula',
    participation_type: 'individu',
    contingent: 'Dojang Uji',
    province: 'DKI Jakarta',
    age_group: 'Cadet',
    gender: 'Putra',
    dan_level: 'Geup 5',
    youtube_url: null,
    verification_status: 'terverifikasi',
    verification_notes: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

test('groupPemulaByClass respects custom manual pool_assignments with uneven pool sizes and order', () => {
  assert.equal(normalizePemulaPoolCode('a'), 'Pool A');
  assert.equal(normalizePemulaPoolCode('grup b'), 'Pool B');
  assert.equal(normalizePemulaPoolCode('2'), 'Pool 2');

  const athletes = [
    makePemulaAthlete('p1', 'Andi'),
    makePemulaAthlete('p2', 'Budi'),
    makePemulaAthlete('p3', 'Candra'),
    makePemulaAthlete('p4', 'Deni'),
    makePemulaAthlete('p5', 'Eko'),
    makePemulaAthlete('p6', 'Fajar'),
  ];

  // First group alphabetically -> build payload with Pool A = [p4, p1], Pool B = [p6, p2, p5, p3]
  const baseClasses = groupPemulaByClass(athletes, {}, 3);
  assert.equal(baseClasses.length, 1);

  const drawing = buildManualPemulaDrawingPayload({
    cls: baseClasses[0],
    pools: [
      { poolCode: 'Pool A', athleteIds: ['p4', 'p1'] },
      { poolCode: 'Pool B', athleteIds: ['p6', 'p2', 'p5', 'p3'] },
    ],
    drawnBy: 'Ploting Manual (Admin)',
  });
  assert.ok(drawing);
  assert.equal(drawing.is_manual_plot, true);

  const plottedClasses = groupPemulaByClass(athletes, { [drawing.id]: drawing }, 3);
  assert.equal(plottedClasses[0].isManualPlot, true);
  assert.equal(plottedClasses[0].pools.length, 2);
  assert.equal(plottedClasses[0].pools[0].poolCode, 'Pool A');
  assert.deepEqual(
    plottedClasses[0].pools[0].athletes.map((a) => a.id),
    ['p4', 'p1']
  );
  assert.equal(plottedClasses[0].pools[1].poolCode, 'Pool B');
  assert.deepEqual(
    plottedClasses[0].pools[1].athletes.map((a) => a.id),
    ['p6', 'p2', 'p5', 'p3']
  );
});

test('buildExcelPemulaDrawings builds manual pools directly from Excel Pool and Urutan hints', () => {
  const imported = [
    makePemulaAthlete('e1', 'Zaki'),
    makePemulaAthlete('e2', 'Rama'),
    makePemulaAthlete('e3', 'Dito'),
    makePemulaAthlete('e4', 'Bagas'),
  ];
  const hints = {
    e1: { poolHint: 'B', orderHint: 2 },
    e2: { poolHint: 'Pool A', orderHint: 2 },
    e3: { poolHint: 'A', orderHint: 1 },
    e4: { poolHint: 'Pool B', orderHint: 1 },
  };

  const drawings = buildExcelPemulaDrawings(imported, hints, [], {});
  assert.equal(drawings.length, 1);
  assert.equal(drawings[0].is_manual_plot, true);
  assert.deepEqual(drawings[0].ordered_athlete_ids, ['e3', 'e2', 'e4', 'e1']);

  const grouped = groupPemulaByClass(imported, { [drawings[0].id]: drawings[0] }, 3);
  assert.deepEqual(
    grouped[0].pools[0].athletes.map((a) => a.name),
    ['Dito', 'Rama']
  );
  assert.deepEqual(
    grouped[0].pools[1].athletes.map((a) => a.name),
    ['Bagas', 'Zaki']
  );
});

test('evaluatePemulaPoolStandings distinguishes scored (selesai or all judges submitted), partial, and unscored athletes', () => {
  const a1 = makePemulaAthlete('pm1', 'Siti');
  const a2 = makePemulaAthlete('pm2', 'Budi');
  const a3 = makePemulaAthlete('pm3', 'Tono');
  const pool = {
    groupName: 'Pool A • Cadet Putra (Pemula)',
    athletes: [a1, a2, a3],
  };

  const matches: Match[] = [
    // pm1: all 3 judges submitted, even though status is 'menunggu' after switching athlete
    {
      id: 'm-pm1',
      match_number: 101,
      arena_code: 'A',
      athlete_id: 'pm1',
      athlete: a1,
      category_name: a1.category_name || 'Pemula Cadet Putra',
      category_type: 'festival',
      level: 'pemula',
      participation_type: 'individu',
      round: 'final',
      group_name: pool.groupName,
      forms_count: 1,
      poomsae_1: 'Taegeuk 1',
      active_form: 1,
      status: 'menunggu',
      is_current: false,
      operator_notes: '',
      final_score: 8.4,
      scores: {
        form1_scores: {
          J1: makeScore('J1', 3.4, 1.7, 1.7, 1.6),
          J2: makeScore('J2', 3.4, 1.7, 1.7, 1.6),
          J3: makeScore('J3', 3.4, 1.7, 1.7, 1.6),
        },
        form2_scores: {},
      },
      started_at: null,
      completed_at: null,
      created_at: '2026-12-17T10:00:00.000Z',
      updated_at: '2026-12-17T10:05:00.000Z',
    },
    // pm2: partial (1/3 judge submitted)
    {
      id: 'm-pm2',
      match_number: 102,
      arena_code: 'A',
      athlete_id: 'pm2',
      athlete: a2,
      category_name: a2.category_name || 'Pemula Cadet Putra',
      category_type: 'festival',
      level: 'pemula',
      participation_type: 'individu',
      round: 'final',
      group_name: pool.groupName,
      forms_count: 1,
      poomsae_1: 'Taegeuk 1',
      active_form: 1,
      status: 'aktif',
      is_current: true,
      operator_notes: '',
      final_score: null,
      scores: {
        form1_scores: {
          J1: makeScore('J1', 3.1, 1.7, 1.7, 1.6),
        },
        form2_scores: {},
      },
      started_at: null,
      completed_at: null,
      created_at: '2026-12-17T10:00:00.000Z',
      updated_at: '2026-12-17T10:06:00.000Z',
    },
  ];

  const standings = evaluatePemulaPoolStandings(pool, matches, BASE_SETTINGS);
  assert.equal(standings.completedCount, 1);
  assert.equal(standings.totalCount, 3);
  assert.equal(standings.isPoolCompleted, false);

  assert.equal(standings.byAthleteId['pm1'].isScored, true);
  assert.equal(standings.byAthleteId['pm1'].submittedJudgeCount, 3);
  assert.equal(standings.byAthleteId['pm1'].requiredJudgeCount, 3);

  assert.equal(standings.byAthleteId['pm2'].isScored, false);
  assert.equal(standings.byAthleteId['pm2'].isInProgress, true);
  assert.equal(standings.byAthleteId['pm2'].submittedJudgeCount, 1);

  assert.equal(standings.byAthleteId['pm3'].isScored, false);
  assert.equal(standings.byAthleteId['pm3'].isInProgress, false);
  assert.equal(standings.byAthleteId['pm3'].submittedJudgeCount, 0);
});

test('16. Speed Kicking: Pukulan=1, Badan=1, Kepala=2, Putar=2 defaults & calculation', () => {
  // Default config
  const defaultCfg = resolveSpeedKickPointConfig(BASE_SETTINGS);
  assert.deepEqual(defaultCfg, {
    punchPoint: 1,
    bodyPoint: 1,
    headPoint: 2,
    spinHeadPoint: 2,
  });

  // Legacy pre-punch stored settings (head=3, spin=4, no speed_kick_punch_point) upgrade cleanly
  // even when merged against BASE_SETTINGS that already includes speed_kick_punch_point
  const rawLegacySnapshot: Partial<TournamentSettings> = {
    name: 'Live Tournament',
    speed_kick_body_point: 1,
    speed_kick_head_point: 3,
    speed_kick_spin_head_point: 4,
  };
  const upgraded = mergeTournamentSettingsWithDefaults(BASE_SETTINGS, rawLegacySnapshot);
  assert.equal(upgraded.speed_kick_punch_point, 1);
  assert.equal(upgraded.speed_kick_body_point, 1);
  assert.equal(upgraded.speed_kick_head_point, 2);
  assert.equal(upgraded.speed_kick_spin_head_point, 2);

  // Explicit custom config after punch field exists is preserved
  const customCfg = resolveSpeedKickPointConfig({
    ...BASE_SETTINGS,
    speed_kick_punch_point: 1.5,
    speed_kick_body_point: 1,
    speed_kick_head_point: 3,
    speed_kick_spin_head_point: 4,
  });
  assert.deepEqual(customCfg, {
    punchPoint: 1.5,
    bodyPoint: 1,
    headPoint: 3,
    spinHeadPoint: 4,
  });

  // Calculation with all 4 strike types (3*1 + 4*1 + 5*2 + 2*2 = 21.0, 14 strikes)
  const calc = calculateSpeedKickJudgePoints(
    { punches: 3, body_kicks: 4, head_kicks: 5, spin_head_kicks: 2 },
    BASE_SETTINGS
  );
  assert.equal(calc.punches, 3);
  assert.equal(calc.total_strikes, 14);
  assert.equal(calc.total_points, 21);

  // Legacy match count without punches field safely treats punches as 0
  const legacyCalc = calculateSpeedKickJudgePoints(
    { body_kicks: 5, head_kicks: 2, spin_head_kicks: 1 },
    BASE_SETTINGS
  );
  assert.equal(legacyCalc.punches, 0);
  assert.equal(legacyCalc.total_strikes, 8);
  assert.equal(legacyCalc.total_points, 11);
});

test('17. Freestyle Poomsae: Technical=6.0, Presentation=4.0, Gamjeom and averaging across judges', () => {
  // Detection helper
  assert.equal(isFreestyleMatch({ category_name: 'Freestyle Poomsae Senior Putra' } as Match), true);
  assert.equal(isFreestyleMatch({ category_name: 'Prestasi Cadet Putri' } as Match), false);
  assert.equal(isFreestyleMatch(undefined, { category_name: 'Individu Freestyle Putri' } as Athlete), true);
  assert.equal(isFreestyleMatch({ poomsae_1: 'Freestyle Video 1' } as Match), true);
  assert.equal(isFreestyleMatch({ scores: { form1_scores: { J1: { is_freestyle: true } } } } as unknown as Match), true);

  // Normalize single judge freestyle score detail
  const rawFsDetail: ScoreDetail = {
    judge_id: 'J1',
    judge_position: 'J1',
    judge_name: 'Wasit 1',
    accuracy: 0,
    minor_deductions: 0,
    major_deductions: 0,
    speed_power: 0,
    rhythm_tempo: 0,
    expression_energy: 0,
    presentation_total: 0,
    gamjeom_count: 1,
    gamjeom_penalty: 0.3,
    total_score: 0,
    submitted_at: '2026-12-17T10:00:00.000Z',
    is_freestyle: true,
    freestyle_technical: {
      jump_side_kick: 0.8,
      multiple_jump_kick: 0.7,
      spin_kick_gradient: 0.9,
      kyeorugi_kicks: 0.6,
      acrobatic_actions: 0.8,
      basic_movements: 0.7,
      technical_total: 4.5,
    },
    freestyle_presentation: {
      creativity: 0.8,
      harmony: 0.8,
      expression_energy: 0.7,
      music_choreography: 0.9,
      presentation_total: 3.2,
    },
  };

  const normalized = normalizeJudgeScoreDetail(rawFsDetail, BASE_SETTINGS);
  assert.equal(normalized.accuracy, 4.5);
  assert.equal(normalized.presentation_total, 3.2);
  assert.equal(normalized.gamjeom_penalty, 0.3);
  assert.equal(normalized.total_score, 7.4);

  // Clamping test: technical capped at 6.0, presentation at 4.0
  const maxFsDetail: ScoreDetail = {
    ...rawFsDetail,
    gamjeom_count: 0,
    gamjeom_penalty: 0,
    freestyle_technical: {
      jump_side_kick: 1.0,
      multiple_jump_kick: 1.0,
      spin_kick_gradient: 1.0,
      kyeorugi_kicks: 1.0,
      acrobatic_actions: 1.0,
      basic_movements: 1.0,
      technical_total: 6.0,
    },
    freestyle_presentation: {
      creativity: 1.0,
      harmony: 1.0,
      expression_energy: 1.0,
      music_choreography: 1.0,
      presentation_total: 4.0,
    },
  };
  const maxNormalized = normalizeJudgeScoreDetail(maxFsDetail, BASE_SETTINGS);
  assert.equal(maxNormalized.accuracy, 6.0);
  assert.equal(maxNormalized.presentation_total, 4.0);
  assert.equal(maxNormalized.total_score, 10.0);

  // Match score averaging across 3 judges
  const fsJudge2: ScoreDetail = {
    ...rawFsDetail,
    judge_id: 'J2',
    judge_position: 'J2',
    freestyle_technical: {
      jump_side_kick: 0.7,
      multiple_jump_kick: 0.7,
      spin_kick_gradient: 0.8,
      kyeorugi_kicks: 0.6,
      acrobatic_actions: 0.7,
      basic_movements: 0.7,
      technical_total: 4.2,
    },
    freestyle_presentation: {
      creativity: 0.7,
      harmony: 0.7,
      expression_energy: 0.7,
      music_choreography: 0.7,
      presentation_total: 2.8,
    },
  };
  const fsJudge3: ScoreDetail = {
    ...rawFsDetail,
    judge_id: 'J3',
    judge_position: 'J3',
    freestyle_technical: {
      jump_side_kick: 0.8,
      multiple_jump_kick: 0.8,
      spin_kick_gradient: 0.8,
      kyeorugi_kicks: 0.7,
      acrobatic_actions: 0.8,
      basic_movements: 0.8,
      technical_total: 4.7,
    },
    freestyle_presentation: {
      creativity: 0.8,
      harmony: 0.8,
      expression_energy: 0.8,
      music_choreography: 0.8,
      presentation_total: 3.2,
    },
  };

  const fsMatch: Match = {
    id: 'm-fs-01',
    match_number: 201,
    arena_code: 'A',
    athlete_id: 'ath-fs-1',
    category_name: 'Freestyle Poomsae Senior',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    round: 'final',
    forms_count: 1,
    poomsae_1: 'Freestyle Poomsae',
    active_form: 1,
    status: 'aktif',
    is_current: true,
    operator_notes: '',
    final_score: null,
    scores: {
      form1_scores: {
        J1: normalizeJudgeScoreDetail(rawFsDetail, BASE_SETTINGS),
        J2: normalizeJudgeScoreDetail(fsJudge2, BASE_SETTINGS),
        J3: normalizeJudgeScoreDetail(fsJudge3, BASE_SETTINGS),
      },
      form2_scores: {},
    },
    started_at: null,
    completed_at: null,
    created_at: '2026-12-17T10:00:00.000Z',
    updated_at: '2026-12-17T10:05:00.000Z',
  };

  const matchCalc = calculateMatchFinalScore(fsMatch, BASE_SETTINGS);
  assert.equal(matchCalc.form1Score, 7.233);
  assert.equal(matchCalc.finalScore, 7.233);
});
