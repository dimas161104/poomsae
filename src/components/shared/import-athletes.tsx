'use client';

import React, { useState, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Athlete, BranchFilter, CategoryType, AthleteLevel, ParticipationType } from '@/types/database';
import { dbService } from '@/lib/db-service';
import {
  buildExcelPemulaDrawings,
  buildExcelSpeedKickDrawings,
  normalizePemulaPoolCode,
  resolveAthletePoomsaeNames,
  type ExcelPemulaPlotHint,
} from '@/lib/bracket-logic';
import {
  formatSpeedKickCategoryName,
  getSportBranch,
  isSpeedKickEntry,
  combineMinSecToSeconds,
} from '@/lib/utils';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Download,
  RefreshCw,
} from 'lucide-react';

interface ImportAthletesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (count: number, skippedCount?: number) => void;
  existingAthletes?: Athlete[];
}

type DefaultBranch = 'auto' | 'poomsae' | 'speed_kick';

export type ImportRowStatus = 'new' | 'existing' | 'duplicate_in_file';

export interface ImportPreviewItem {
  athlete: Athlete;
  status: ImportRowStatus;
}

export interface PreparedImportResult {
  items: ImportPreviewItem[];
  newAthletes: Athlete[];
  skippedExistingCount: number;
  skippedInFileCount: number;
  poomsaeCount: number;
  speedKickCount: number;
  poomsaeNewCount: number;
  speedKickNewCount: number;
}

function normalizeKey(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function normalizeCompareText(raw?: string | null): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeAgeGroupForCompare(raw?: string | null): string {
  return normalizeCompareText(raw)
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getAthleteDedupeKey(athlete: Athlete): string {
  const branch = getSportBranch(athlete);
  const name = normalizeCompareText(athlete.name);
  const contingent = normalizeCompareText(athlete.contingent || '-');
  const ageGroup = normalizeAgeGroupForCompare(athlete.age_group);
  const gender = normalizeCompareText(athlete.gender);

  if (branch === 'speed_kick') {
    return ['speed_kick', name, contingent, ageGroup, gender].join('|');
  }

  const participation = athlete.participation_type === 'pair' ? 'pair' : 'individu';
  const partner = participation === 'pair' ? normalizeCompareText(athlete.athlete2_name) : '';
  const level = athlete.level || '';
  const style = normalizeCompareText(athlete.category_name).includes('freestyle')
    ? 'freestyle'
    : 'recognized';

  return ['poomsae', name, partner, contingent, ageGroup, gender, participation, level, style].join('|');
}

export function prepareAthletesForImport(
  parsedAthletes: Athlete[],
  existingAthletes: Athlete[],
  branchFilter: BranchFilter,
  forceImportExisting: boolean = false
): PreparedImportResult {
  const existingKeys = new Set(existingAthletes.map((a) => getAthleteDedupeKey(a)));
  const seenInUpload = new Set<string>();

  const branchMatched = parsedAthletes.filter((a) => {
    const isSk = isSpeedKickEntry(a);
    if (branchFilter === 'speed_kick') return isSk;
    if (branchFilter === 'poomsae') return !isSk;
    return true;
  });

  const items: ImportPreviewItem[] = [];
  const newAthletes: Athlete[] = [];
  let skippedExistingCount = 0;
  let skippedInFileCount = 0;
  let poomsaeCount = 0;
  let speedKickCount = 0;
  let poomsaeNewCount = 0;
  let speedKickNewCount = 0;

  branchMatched.forEach((athlete) => {
    const isSk = isSpeedKickEntry(athlete);
    if (isSk) speedKickCount += 1;
    else poomsaeCount += 1;

    const key = getAthleteDedupeKey(athlete);
    if (!forceImportExisting && existingKeys.has(key)) {
      skippedExistingCount += 1;
      items.push({ athlete, status: 'existing' });
      return;
    }

    if (seenInUpload.has(key)) {
      skippedInFileCount += 1;
      items.push({ athlete, status: 'duplicate_in_file' });
      return;
    }

    seenInUpload.add(key);
    newAthletes.push(athlete);
    if (isSk) speedKickNewCount += 1;
    else poomsaeNewCount += 1;
    items.push({ athlete, status: 'new' });
  });

  return {
    items,
    newAthletes,
    skippedExistingCount,
    skippedInFileCount,
    poomsaeCount,
    speedKickCount,
    poomsaeNewCount,
    speedKickNewCount,
  };
}

function pickColumn(row: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = row[alias];
    if (val !== undefined && val.trim() !== '') {
      return val.trim();
    }
  }
  return '';
}

function detectBranch(
  cabangVal: string,
  sheetName: string,
  fallback: DefaultBranch,
  rowText: string = ''
): 'poomsae' | 'speed_kick' {
  const combined = `${cabangVal} ${sheetName} ${rowText}`.toLowerCase();
  if (
    combined.includes('speed') ||
    combined.includes('kick') ||
    combined.includes('speedkicking') ||
    combined.includes('speedkick') ||
    combined.includes('speedkicing') ||
    combined.includes('speedkik') ||
    combined.includes('tendangan') ||
    combined.includes('kecepatan') ||
    /\bsk\b/.test(combined)
  ) {
    return 'speed_kick';
  }
  if (
    combined.includes('poomsae') ||
    combined.includes('pumsae') ||
    combined.includes('festival') ||
    combined.includes('jurus') ||
    combined.includes('taegeuk') ||
    combined.includes('tageuk')
  ) {
    return 'poomsae';
  }
  return fallback === 'speed_kick' ? 'speed_kick' : 'poomsae';
}

function parseGender(
  raw: string,
  isSpeedKick: boolean,
  isPair: boolean
): 'Putra' | 'Putri' | 'Campuran' {
  const v = raw.toLowerCase().trim();
  if (v === 'putri' || v === 'p' || v === 'perempuan' || v === 'wanita' || v === 'female' || v === 'f') {
    return 'Putri';
  }
  if (!isSpeedKick && (v === 'campuran' || v === 'mix' || v === 'mixed' || (isPair && v === 'c'))) {
    return 'Campuran';
  }
  return 'Putra';
}

function parseForm2StartSecondsInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const secs = parseInt(trimmed, 10);
    return secs > 0 ? Math.min(7200, secs) : null;
  }
  const colonParts = trimmed.split(':').map((p) => p.trim());
  if (colonParts.length === 2 && colonParts.every((p) => /^\d+$/.test(p))) {
    return combineMinSecToSeconds(colonParts[0], colonParts[1]);
  }
  return null;
}

export type DefaultLevel = 'auto' | 'prestasi' | 'pemula';
export type DefaultAgeGroup = 'auto' | 'Pra-Cadet' | 'Cadet' | 'Junior' | 'Senior' | 'U30' | 'U40' | 'Usia Dini';
export type DefaultGender = 'auto' | 'Putra' | 'Putri' | 'Campuran';

function inferGender(
  explicitVal: string,
  fallbackGender: DefaultGender,
  isSpeedKick: boolean,
  isPair: boolean,
  ...contexts: string[]
): 'Putra' | 'Putri' | 'Campuran' {
  if (fallbackGender !== 'auto' && (!explicitVal || explicitVal.trim() === '')) {
    return fallbackGender;
  }
  const v = (explicitVal || '').toLowerCase().trim();
  if (
    v === 'putri' ||
    v === 'p' ||
    v === 'perempuan' ||
    v === 'wanita' ||
    v === 'female' ||
    v === 'f' ||
    v === 'girl' ||
    v.includes('putri')
  ) {
    return 'Putri';
  }
  if (
    !isSpeedKick &&
    (v === 'campuran' ||
      v === 'mix' ||
      v === 'mixed' ||
      v === 'c' ||
      v.includes('campuran') ||
      v.includes('mix') ||
      (isPair && v === 'c'))
  ) {
    return 'Campuran';
  }
  if (
    v === 'putra' ||
    v === 'l' ||
    v === 'laki-laki' ||
    v === 'laki laki' ||
    v === 'pria' ||
    v === 'male' ||
    v === 'm' ||
    v === 'boy' ||
    v.includes('putra')
  ) {
    return 'Putra';
  }

  const combined = contexts.join(' ').toLowerCase();
  if (combined.includes('putri') || combined.includes('perempuan') || combined.includes('wanita') || combined.includes('female')) {
    return 'Putri';
  }
  if (!isSpeedKick && (combined.includes('campuran') || combined.includes('mixed') || combined.includes('mix'))) {
    return 'Campuran';
  }
  if (combined.includes('putra') || combined.includes('laki') || combined.includes('pria') || combined.includes('male')) {
    return 'Putra';
  }

  if (fallbackGender !== 'auto') return fallbackGender;
  return 'Putra';
}

function inferAgeGroup(explicitVal: string, fallbackAgeGroup: DefaultAgeGroup, ...contexts: string[]): string {
  const raw = (explicitVal || '').trim();
  const combined = `${raw} ${contexts.join(' ')}`.toLowerCase();

  if (combined.includes('pra cadet') || combined.includes('pracadet') || combined.includes('pra-cadet') || combined.includes('u12') || combined.includes('u-12') || combined.includes('under 12') || combined.includes('anak')) {
    return 'Pra-Cadet';
  }
  if (combined.includes('cadet') || combined.includes('kadet') || combined.includes('u14') || combined.includes('u-14') || combined.includes('under 14')) {
    return 'Cadet';
  }
  if (combined.includes('junior') || combined.includes('u17') || combined.includes('u-17') || combined.includes('under 17') || combined.includes('u21') || combined.includes('u-21') || combined.includes('remaja')) {
    return 'Junior';
  }
  if (combined.includes('u30') || combined.includes('u-30') || combined.includes('under 30')) {
    return 'U30';
  }
  if (combined.includes('u40') || combined.includes('u-40') || combined.includes('under 40')) {
    return 'U40';
  }
  if (combined.includes('u50') || combined.includes('u-50') || combined.includes('under 50')) {
    return 'U50';
  }
  if (combined.includes('u60') || combined.includes('u-60') || combined.includes('under 60')) {
    return 'U60';
  }
  if (combined.includes('u65') || combined.includes('u-65') || combined.includes('under 65')) {
    return 'U65';
  }
  if (combined.includes('senior') || combined.includes('dewasa')) {
    return 'Senior';
  }
  if (combined.includes('pra usia dini') || combined.includes('pra-usia-dini') || combined.includes('toddler')) {
    return 'Pra Usia Dini';
  }
  if (combined.includes('usia dini') || combined.includes('infant')) {
    return 'Usia Dini';
  }
  if (fallbackAgeGroup !== 'auto') {
    return fallbackAgeGroup;
  }
  if (raw && raw.toLowerCase() !== 'senior') {
    return raw;
  }
  return 'Senior';
}

function inferLevel(
  explicitVal: string,
  fallbackLevel: DefaultLevel,
  ...contexts: string[]
): AthleteLevel {
  const combined = `${explicitVal} ${contexts.join(' ')}`.toLowerCase();
  if (
    combined.includes('pemula') ||
    combined.includes('festival') ||
    combined.includes('beginner') ||
    combined.includes('novice') ||
    combined.includes('dasar') ||
    combined.includes('geup')
  ) {
    return 'pemula';
  }
  if (
    combined.includes('prestasi') ||
    combined.includes('elite') ||
    combined.includes('advanced') ||
    combined.includes('dan') ||
    combined.includes('open')
  ) {
    return 'prestasi';
  }
  if (fallbackLevel === 'pemula') return 'pemula';
  if (fallbackLevel === 'prestasi') return 'prestasi';
  return 'prestasi';
}

function parseTaegeukColumns(
  row: Record<string, string>,
  resolvedLevel: AthleteLevel | null,
  isFreestyle: boolean
): { poomsae_1: string; poomsae_2?: string } {
  const t1 = pickColumn(row, [
    'tageuk',
    'tageuk_1',
    'tageuk1',
    'taegeuk',
    'taegeuk_1',
    'taegeuk1',
    'poomsae',
    'poomsae_1',
    'poomsae1',
    'nama_tageuk',
    'nama_taegeuk',
    'gerakan_1',
    'gerakan1',
    'nama_gerakan',
    'nama_gerakan_1',
    'jurus_1',
    'jurus',
    'pumsae_1',
    'pumsae1',
    'bentuk_1',
    'bentuk',
    'form_1',
    'form1',
  ]);

  const t2 = pickColumn(row, [
    'tageuk_2',
    'tageuk2',
    'tageuk_2',
    'tageuk2',
    'taegeuk_2',
    'taegeuk2',
    'poomsae_2',
    'poomsae2',
    'nama_tageuk_2',
    'nama_taegeuk_2',
    'gerakan_2',
    'gerakan2',
    'nama_gerakan_2',
    'jurus_2',
    'pumsae_2',
    'pumsae2',
    'bentuk_2',
    'form_2',
    'form2',
  ]);

  if (t1) {
    const separators = /,|\/|&|\s+-\s+/;
    if (separators.test(t1) && !t2) {
      const parts = t1.split(separators).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        return {
          poomsae_1: parts[0].slice(0, 120),
          poomsae_2: parts[1].slice(0, 120),
        };
      }
    }
  }

  const resolved = resolveAthletePoomsaeNames({
    level: resolvedLevel,
    category_name: isFreestyle ? 'Freestyle' : 'Recognized',
    poomsae_1: t1,
    poomsae_2: t2,
  });

  return {
    poomsae_1: resolved.poomsae_1,
    poomsae_2: resolved.poomsae_2,
  };
}

export function parseWorkbookToAthletes(
  workbook: XLSX.WorkBook,
  selectedSheet: string,
  fallbackBranch: DefaultBranch,
  outPlotHints?: Record<string, ExcelPemulaPlotHint>,
  ignoreSampleRows: boolean = true,
  fallbackLevel: DefaultLevel = 'auto',
  fallbackAgeGroup: DefaultAgeGroup = 'auto',
  fallbackGender: DefaultGender = 'auto'
): Athlete[] {
  const sheetsToRead =
    selectedSheet === 'ALL' ? workbook.SheetNames : workbook.SheetNames.filter((n) => n === selectedSheet);

  const athletes: Athlete[] = [];
  const timestamp = Date.now();
  const nowIso = new Date().toISOString();

  sheetsToRead.forEach((sheetName, sheetIdx) => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return;

    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: false,
    });

    rawRows.forEach((rawRow, rowIdx) => {
      const row: Record<string, string> = {};
      Object.entries(rawRow).forEach(([k, v]) => {
        row[normalizeKey(k)] = String(v ?? '').trim();
      });

      const name = pickColumn(row, [
        'nama',
        'nama_atlet',
        'nama_lengkap',
        'nama_peserta',
        'atlet',
        'atlet_1',
        'nama_atlet_1',
        'peserta',
        'name',
      ]);
      const normalizedName = name.toLowerCase();
      const isHeaderOrSample =
        !name ||
        normalizedName === 'nama' ||
        normalizedName === 'name' ||
        normalizedName === 'nama peserta' ||
        normalizedName === 'nama lengkap' ||
        normalizedName === 'nama atlet' ||
        normalizedName === 'atlet' ||
        normalizedName === 'peserta' ||
        (ignoreSampleRows && [
          'bayu segara',
          'rafi pratama',
          'dewi sartika',
          'reza pahlevi',
          'nadia kusuma',
        ].includes(normalizedName));

      if (isHeaderOrSample) return;

      const partner = pickColumn(row, [
        'nama_partner',
        'partner',
        'atlet_2',
        'nama_atlet_2',
        'pasangan',
        'partner_pair',
        'athlete2_name',
      ]);

      const cabangRaw = pickColumn(row, [
        'cabang',
        'cabang_lomba',
        'cabor',
        'event',
        'jenis_lomba',
        'category_type',
      ]);

      const explicitAgeGroup = pickColumn(row, [
        'kelompok_usia',
        'kelompok_umur',
        'usia',
        'umur',
        'kelas_usia',
        'kelas_umur',
        'age_group',
        'divisi_usia',
        'kelompok',
        'kategori',
        'golongan',
        'division',
        'age',
      ]);
      const rowTextSummary = Object.values(row).join(' ');
      const branch = detectBranch(cabangRaw, sheetName, fallbackBranch, rowTextSummary);
      const isSpeedKick = branch === 'speed_kick';
      const ageGroup = inferAgeGroup(explicitAgeGroup, fallbackAgeGroup, cabangRaw, sheetName, rowTextSummary);

      const youtubeUrl = pickColumn(row, [
        'youtube_url',
        'youtube_url_1',
        'youtube',
        'youtube_1',
        'youtube1',
        'link_youtube',
        'link_youtube_1',
        'video',
        'video_1',
        'link_video',
        'link_video_1',
        'url',
        'url_1',
      ]);
      const youtubeUrl2 = pickColumn(row, [
        'youtube_url_2',
        'youtube_2',
        'youtube2',
        'link_youtube_2',
        'link_youtube2',
        'video_2',
        'video2',
        'link_video_2',
        'url_2',
        'link_2',
      ]);

      const poomsaeStyleRaw = pickColumn(row, [
        'tipe_poomsae',
        'jenis_poomsae',
        'gaya_poomsae',
        'gaya',
        'style',
        'poomsae_type',
        'poomsae_style',
      ]);
      const poomsaeStyle: 'Recognized' | 'Freestyle' =
        poomsaeStyleRaw.toLowerCase().includes('freestyle') ||
        cabangRaw.toLowerCase().includes('freestyle')
          ? 'Freestyle'
          : 'Recognized';

      const levelRaw = pickColumn(row, [
        'tingkatan',
        'level',
        'divisi',
        'kelas',
        'grade',
        'tingkat',
        'klasifikasi',
        'status',
        'kategori_tingkatan',
      ]);
      let resolvedLevel: AthleteLevel | null = isSpeedKick
        ? null
        : inferLevel(levelRaw, fallbackLevel, cabangRaw, sheetName, rowTextSummary, ageGroup);

      // Business rule: For non-freestyle Poomsae, if video 2 link is empty, level defaults to pemula
      if (!isSpeedKick && poomsaeStyle !== 'Freestyle' && (!youtubeUrl2 || youtubeUrl2.trim() === '')) {
        resolvedLevel = 'pemula';
      }

      const partRaw = pickColumn(row, ['partisipasi', 'format', 'tipe', 'participation_type']);
      const resolvedParticipation: ParticipationType = isSpeedKick
        ? 'individu'
        : partRaw.toLowerCase().includes('pair') ||
            partRaw.toLowerCase().includes('pasangan') ||
            Boolean(partner)
          ? 'pair'
          : 'individu';

      const genderRaw = pickColumn(row, [
        'gender',
        'jenis_kelamin',
        'jk',
        'sex',
        'putra_putri',
        'kelamin',
        'kategori_gender',
      ]);
      const resolvedGender = inferGender(
        genderRaw,
        fallbackGender,
        isSpeedKick,
        resolvedParticipation === 'pair',
        cabangRaw,
        sheetName,
        rowTextSummary
      );

      const contingent =
        pickColumn(row, ['kontingen', 'dojang', 'klub', 'club', 'pengcab', 'pengprov', 'tim', 'team']) ||
        '-';
      const province = pickColumn(row, ['provinsi', 'propinsi', 'daerah', 'province']) || '-';
      const danLevel =
        pickColumn(row, ['sabuk', 'tingkatan_sabuk', 'geup', 'dan', 'dan_level', 'belt']) ||
        (isSpeedKick ? 'Geup 4' : resolvedLevel === 'pemula' ? 'Geup 4' : 'Dan I');

      const resolvedCategoryType: CategoryType = isSpeedKick
        ? 'speed_kick'
        : resolvedLevel === 'pemula'
          ? 'festival'
          : 'prestasi';

      const levelLabel = resolvedLevel === 'pemula' ? 'Pemula' : 'Prestasi';
      const resolvedCategoryName = isSpeedKick
        ? formatSpeedKickCategoryName(ageGroup, resolvedGender)
        : `Poomsae ${poomsaeStyle} ${ageGroup} ${resolvedGender} ${levelLabel} ${resolvedParticipation === 'pair' ? 'Pair' : 'Individu'}`;

      const resolvedPoomsaeNames = parseTaegeukColumns(
        row,
        resolvedLevel,
        poomsaeStyle === 'Freestyle'
      );

      const form2StartRaw = pickColumn(row, [
        'mulai_gerakan_2',
        'waktu_gerakan_2',
        'start_gerakan_2',
        'mulai_g2',
        'form2_start',
        'form2_start_seconds',
      ]);
      const form2StartSeconds =
        !isSpeedKick && youtubeUrl2
          ? parseForm2StartSecondsInput(form2StartRaw)
          : null;

      const poolRaw = pickColumn(row, [
        'pool',
        'pool_pemula',
        'grup',
        'grup_pemula',
        'kelompok_pool',
        'bagan_pool',
      ]);
      const orderRaw = pickColumn(row, [
        'urutan',
        'no_urut',
        'urutan_tampil',
        'urut',
        'seed',
        'order',
        'no_tampil',
      ]);
      const parsedOrder = /^\d+$/.test(orderRaw) ? parseInt(orderRaw, 10) : undefined;

      const branchKey = isSpeedKick ? 'sk' : 'pm';
      const athleteId = `ath-xls-${branchKey}-${timestamp}-s${sheetIdx}-r${rowIdx}`;

      if (outPlotHints && !isSpeedKick && resolvedLevel === 'pemula' && (poolRaw || parsedOrder !== undefined)) {
        outPlotHints[athleteId] = {
          poolHint: poolRaw ? normalizePemulaPoolCode(poolRaw) : undefined,
          orderHint: parsedOrder,
        };
      }

      const idbagan = pickColumn(row, [
        'idbagan',
        'id_bagan',
        'kategori',
        'category',
        'kode_kategori',
        'id_kategori',
      ]);

      athletes.push({
        id: athleteId,
        name: name.slice(0, 120),
        athlete2_name: !isSpeedKick && resolvedParticipation === 'pair' && partner ? partner.slice(0, 120) : null,
        initials: name
          .split(' ')
          .filter(Boolean)
          .map((w) => w[0])
          .join('')
          .slice(0, 3)
          .toUpperCase(),
        category_id: isSpeedKick ? 'cat-speed_kick' : `cat-poomsae-${resolvedCategoryType}`,
        category_name: resolvedCategoryName.slice(0, 160),
        idbagan: idbagan ? idbagan.slice(0, 100) : null,
        category_type: resolvedCategoryType,
        level: resolvedLevel,
        participation_type: resolvedParticipation,
        contingent: contingent.slice(0, 160),
        province: province.slice(0, 100),
        gender: resolvedGender,
        age_group: ageGroup.slice(0, 64),
        dan_level: danLevel.slice(0, 64),
        youtube_url: youtubeUrl ? youtubeUrl.slice(0, 300) : null,
        youtube_url_2:
          !isSpeedKick && youtubeUrl2
            ? youtubeUrl2.slice(0, 300)
            : null,
        form2_start_seconds: form2StartSeconds,
        poomsae_1: !isSpeedKick ? resolvedPoomsaeNames.poomsae_1.slice(0, 120) : null,
        poomsae_2:
          !isSpeedKick && resolvedPoomsaeNames.poomsae_2
            ? resolvedPoomsaeNames.poomsae_2.slice(0, 120)
            : null,
        verification_status: 'menunggu',
        verification_notes: `Diimpor dari Excel (${sheetName})`,
        created_at: nowIso,
        updated_at: nowIso,
      });
    });
  });

  return athletes;
}

export function ImportAthletesModal({
  isOpen,
  onClose,
  onSuccess,
  existingAthletes,
}: ImportAthletesModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [defaultBranch, setDefaultBranch] = useState<DefaultBranch>('auto');
  const [defaultLevel, setDefaultLevel] = useState<DefaultLevel>('auto');
  const [defaultAgeGroup, setDefaultAgeGroup] = useState<DefaultAgeGroup>('auto');
  const [defaultGender, setDefaultGender] = useState<DefaultGender>('auto');
  const [importBranchFilter, setImportBranchFilter] = useState<BranchFilter>('all');
  const [hideSkippedInPreview, setHideSkippedInPreview] = useState<boolean>(false);
  const [ignoreSampleRows, setIgnoreSampleRows] = useState<boolean>(true);
  const [forceImportExisting, setForceImportExisting] = useState<boolean>(false);
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('ALL');
  const [parsedAthletes, setParsedAthletes] = useState<Athlete[]>([]);
  const [excelPlotHints, setExcelPlotHints] = useState<Record<string, ExcelPemulaPlotHint>>({});
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const resetModalState = () => {
    setWorkbook(null);
    setFileName('');
    setSheetNames([]);
    setSelectedSheet('ALL');
    setParsedAthletes([]);
    setExcelPlotHints({});
    setImportBranchFilter('all');
    setHideSkippedInPreview(false);
    setErrorMsg('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    resetModalState();
    onClose();
  };

  const handleDownloadExcelTemplate = () => {
    const wb = XLSX.utils.book_new();

    const poomsaeRows = [
      {
        Cabang: 'Poomsae',
        Kategori: 'U30 Putra Prestasi',
        Tipe_Poomsae: 'Recognized',
        Nama: 'Bayu Segara',
        Nama_Partner: '',
        Kelompok_Usia: 'Senior',
        Tingkatan: 'Prestasi',
        Partisipasi: 'Individu',
        Taegeuk_1: 'Koryo',
        Taegeuk_2: 'Taegeuk 8 Jang',
        Pool: '',
        Urutan: '',
        Kontingen: 'Pengcab Bandung',
        Provinsi: 'Jawa Barat',
        Gender: 'Putra',
        Sabuk: 'Dan II',
        YouTube_URL: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
        YouTube_URL_2: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      },
      {
        Cabang: 'Poomsae',
        Tipe_Poomsae: 'Recognized',
        Nama: 'Rafi Pratama',
        Nama_Partner: '',
        Kelompok_Usia: 'Cadet',
        Tingkatan: 'Pemula',
        Partisipasi: 'Individu',
        Taegeuk_1: 'Taegeuk 2 Jang',
        Taegeuk_2: '',
        Pool: 'Pool A',
        Urutan: 1,
        Kontingen: 'Dojang Garuda',
        Provinsi: 'DKI Jakarta',
        Gender: 'Putra',
        Sabuk: 'Geup 5',
        YouTube_URL: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
        YouTube_URL_2: '',
      },
      {
        Cabang: 'Poomsae',
        Tipe_Poomsae: 'Freestyle',
        Nama: 'Dewi Sartika',
        Nama_Partner: 'Taufik Hidayat',
        Kelompok_Usia: 'Junior',
        Tingkatan: 'Prestasi',
        Partisipasi: 'Pair',
        Taegeuk_1: 'Freestyle Video 1',
        Taegeuk_2: 'Freestyle Video 2',
        Pool: '',
        Urutan: '',
        Kontingen: 'Dojang Nusantara',
        Provinsi: 'DI Yogyakarta',
        Gender: 'Campuran',
        Sabuk: 'Dan I',
        YouTube_URL: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
        YouTube_URL_2: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      },
    ];

    const speedKickRows = [
      {
        Cabang: 'Speed Kicking',
        Nama: 'Reza Pahlevi',
        Kelompok_Usia: 'Senior',
        Kontingen: 'Pengprov Banten',
        Provinsi: 'Banten',
        Gender: 'Putra',
        Sabuk: 'Dan I',
        YouTube_URL: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      },
      {
        Cabang: 'Speed Kicking',
        Nama: 'Nadia Kusuma',
        Kelompok_Usia: 'Cadet',
        Kontingen: 'Dojang Garuda',
        Provinsi: 'DKI Jakarta',
        Gender: 'Putri',
        Sabuk: 'Geup 3',
        YouTube_URL: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      },
    ];

    const wsPoomsae = XLSX.utils.json_to_sheet(poomsaeRows);
    wsPoomsae['!cols'] = [
      { wch: 15 },
      { wch: 15 },
      { wch: 24 },
      { wch: 22 },
      { wch: 15 },
      { wch: 12 },
      { wch: 13 },
      { wch: 18 },
      { wch: 18 },
      { wch: 11 },
      { wch: 9 },
      { wch: 22 },
      { wch: 16 },
      { wch: 12 },
      { wch: 12 },
      { wch: 38 },
      { wch: 38 },
    ];

    const wsSpeedKick = XLSX.utils.json_to_sheet(speedKickRows);
    wsSpeedKick['!cols'] = [
      { wch: 16 },
      { wch: 24 },
      { wch: 15 },
      { wch: 22 },
      { wch: 16 },
      { wch: 12 },
      { wch: 12 },
      { wch: 38 },
    ];

    XLSX.utils.book_append_sheet(wb, wsPoomsae, 'Poomsae');
    XLSX.utils.book_append_sheet(wb, wsSpeedKick, 'Speed_Kicking');
    XLSX.writeFile(wb, 'Template_Peserta_Poomsae_SpeedKicking.xlsx');
  };

  const processExcelFile = (file: File) => {
    setErrorMsg('');
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['xlsx', 'xls', 'xlsm', 'csv'].includes(ext)) {
      setErrorMsg('Format file tidak didukung. Silakan unggah file Excel (.xlsx atau .xls).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const buffer = event.target?.result;
        if (!buffer) {
          setErrorMsg('Gagal membaca isi berkas Excel.');
          return;
        }
        const wb = XLSX.read(buffer, { type: 'array' });
        if (!wb.SheetNames || wb.SheetNames.length === 0) {
          setErrorMsg('File Excel tidak memiliki worksheet.');
          return;
        }

        const hints: Record<string, ExcelPemulaPlotHint> = {};
        const parsed = parseWorkbookToAthletes(wb, 'ALL', defaultBranch, hints, ignoreSampleRows, defaultLevel, defaultAgeGroup, defaultGender);
        if (parsed.length === 0) {
          setErrorMsg(
            'Tidak ditemukan baris peserta yang valid. Pastikan ada kolom header "Nama" (atau "Nama_Atlet") pada baris pertama.'
          );
          return;
        }

        setWorkbook(wb);
        setFileName(file.name);
        setSheetNames(wb.SheetNames);
        setSelectedSheet('ALL');
        setParsedAthletes(parsed);
        setExcelPlotHints(hints);
      } catch (err: unknown) {
        setErrorMsg(
          'Gagal membaca file Excel: ' + (err instanceof Error ? err.message : String(err))
        );
      }
    };
    reader.onerror = () => {
      setErrorMsg('Terjadi kesalahan saat membaca file dari perangkat Anda.');
    };
    reader.readAsArrayBuffer(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processExcelFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processExcelFile(file);
    }
  };

  const handleReparse = (
    nextSheet: string,
    nextBranch: DefaultBranch,
    nextIgnoreSample?: boolean,
    nextLevel?: DefaultLevel,
    nextAgeGroup?: DefaultAgeGroup,
    nextGender?: DefaultGender
  ) => {
    setSelectedSheet(nextSheet);
    setDefaultBranch(nextBranch);
    const ignore = nextIgnoreSample ?? ignoreSampleRows;
    if (nextIgnoreSample !== undefined) setIgnoreSampleRows(nextIgnoreSample);
    const lvl = nextLevel ?? defaultLevel;
    if (nextLevel !== undefined) setDefaultLevel(nextLevel);
    const ageG = nextAgeGroup ?? defaultAgeGroup;
    if (nextAgeGroup !== undefined) setDefaultAgeGroup(nextAgeGroup);
    const gnd = nextGender ?? defaultGender;
    if (nextGender !== undefined) setDefaultGender(nextGender);
    if (!workbook) return;
    const hints: Record<string, ExcelPemulaPlotHint> = {};
    const parsed = parseWorkbookToAthletes(workbook, nextSheet, nextBranch, hints, ignore, lvl, ageG, gnd);
    setParsedAthletes(parsed);
    setExcelPlotHints(hints);
    if (parsed.length === 0) {
      setErrorMsg('Sheet yang dipilih tidak memiliki baris peserta yang valid.');
    } else {
      setErrorMsg('');
    }
  };

  const totalPoomsaeInFile = useMemo(
    () => parsedAthletes.filter((a) => !isSpeedKickEntry(a)).length,
    [parsedAthletes]
  );
  const totalSpeedKickInFile = useMemo(
    () => parsedAthletes.filter((a) => isSpeedKickEntry(a)).length,
    [parsedAthletes]
  );

  const prepared = useMemo(() => {
    const currentExisting = existingAthletes ?? dbService.getAthletes();
    return prepareAthletesForImport(parsedAthletes, currentExisting, importBranchFilter, forceImportExisting);
  }, [parsedAthletes, existingAthletes, importBranchFilter, forceImportExisting]);

  const totalSkipped = prepared.skippedExistingCount + prepared.skippedInFileCount;
  const visibleItems = useMemo(
    () =>
      hideSkippedInPreview
        ? prepared.items.filter((item) => item.status === 'new')
        : prepared.items,
    [prepared.items, hideSkippedInPreview]
  );

  const handleCommitImport = () => {
    if (prepared.newAthletes.length === 0) return;
    const currentExisting = existingAthletes ?? dbService.getAthletes();
    const pemulaDrawings = buildExcelPemulaDrawings(
      prepared.newAthletes,
      excelPlotHints,
      currentExisting,
      dbService.getBracketDrawings()
    );
    const speedKickDrawings = buildExcelSpeedKickDrawings(
      prepared.newAthletes,
      excelPlotHints,
      currentExisting,
      dbService.getBracketDrawings()
    );
    const allExcelDrawings = [...pemulaDrawings, ...speedKickDrawings];
    dbService.bulkAddAthletes(prepared.newAthletes);
    if (allExcelDrawings.length > 0) {
      void dbService.saveMultipleBracketDrawings(allExcelDrawings);
    }
    onSuccess(prepared.newAthletes.length, totalSkipped);
    resetModalState();
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6 rounded-3xl">
        <DialogHeader className="pb-3 border-b border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-black text-gray-900">
                  Import Data Peserta dari Excel (.xlsx / .xls)
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500">
                  Mendukung impor Poomsae, Speed Kicking, atau keduanya sekaligus — data yang sudah ada di sistem otomatis dilewati.
                </DialogDescription>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadExcelTemplate}
              className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              Unduh Template Excel (.xlsx)
            </Button>
          </div>
        </DialogHeader>

        {/* Branch Import Filter + Default Detection Selector */}
        <div className="space-y-2 py-3 border-b border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-gray-700">Cabang yang Diimpor:</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    id: 'all',
                    label: workbook
                      ? `Semua (${parsedAthletes.length})`
                      : 'Semua (Poomsae & Speed Kicking)',
                  },
                  {
                    id: 'poomsae',
                    label: workbook ? `Poomsae Saja (${totalPoomsaeInFile})` : 'Poomsae Saja',
                  },
                  {
                    id: 'speed_kick',
                    label: workbook
                      ? `Speed Kicking Saja (${totalSpeedKickInFile})`
                      : 'Speed Kicking Saja',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setImportBranchFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    importBranchFilter === opt.id
                      ? opt.id === 'speed_kick'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : opt.id === 'poomsae'
                          ? 'bg-[#C8102E] text-white shadow-xs'
                          : 'bg-gray-900 text-white shadow-xs'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-gray-500">Deteksi Cabang Lomba (jika kolom Cabang kosong):</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Otomatis (Kolom / Nama Sheet)' },
                  { id: 'poomsae', label: 'Default: Poomsae' },
                  { id: 'speed_kick', label: 'Default: Speed Kicking' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleReparse(selectedSheet, opt.id, ignoreSampleRows, defaultLevel, defaultAgeGroup, defaultGender)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    defaultBranch === opt.id
                      ? opt.id === 'speed_kick'
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : 'bg-red-50 text-[#C8102E] border border-red-200'
                      : 'bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-gray-500">Default Tingkatan (jika kolom kosong):</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Otomatis (Kolom/Keyword)' },
                  { id: 'prestasi', label: 'Default: Prestasi' },
                  { id: 'pemula', label: 'Default: Pemula' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleReparse(selectedSheet, defaultBranch, ignoreSampleRows, opt.id, defaultAgeGroup, defaultGender)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    defaultLevel === opt.id
                      ? 'bg-red-50 text-[#C8102E] border border-red-200'
                      : 'bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-gray-500">Default Kelompok Umur (jika kosong):</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Otomatis (Kolom/Keyword)' },
                  { id: 'Pra-Cadet', label: 'Pra-Cadet' },
                  { id: 'Cadet', label: 'Cadet' },
                  { id: 'Junior', label: 'Junior' },
                  { id: 'Senior', label: 'Senior' },
                  { id: 'Usia Dini', label: 'Usia Dini' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleReparse(selectedSheet, defaultBranch, ignoreSampleRows, defaultLevel, opt.id, defaultGender)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    defaultAgeGroup === opt.id
                      ? 'bg-red-50 text-[#C8102E] border border-red-200'
                      : 'bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-gray-500">Default Gender (jika kosong):</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Otomatis (Kolom/Keyword)' },
                  { id: 'Putra', label: 'Putra' },
                  { id: 'Putri', label: 'Putri' },
                  { id: 'Campuran', label: 'Campuran' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleReparse(selectedSheet, defaultBranch, ignoreSampleRows, defaultLevel, defaultAgeGroup, opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    defaultGender === opt.id
                      ? 'bg-red-50 text-[#C8102E] border border-red-200'
                      : 'bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100/60 mt-2 pt-2">
            <label className="flex items-center gap-2 text-[11px] font-bold text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={ignoreSampleRows}
                onChange={(e) => {
                  const val = e.target.checked;
                  setIgnoreSampleRows(val);
                  handleReparse(selectedSheet, defaultBranch, val);
                }}
                className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
              />
              Otomatis abaikan baris contoh/template bawaan (Bayu Segara, Rafi Pratama, dll.)
            </label>
            <label className="flex items-center gap-2 text-[11px] font-bold text-emerald-800 cursor-pointer">
              <input
                type="checkbox"
                checked={forceImportExisting}
                onChange={(e) => setForceImportExisting(e.target.checked)}
                className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
              />
              Paksa impor peserta (Force Import)
            </label>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2 mt-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!workbook ? (
          <div className="space-y-4 py-4 flex-1 overflow-y-auto">
            {/* Drag & Drop Excel Upload Area */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-emerald-500 bg-emerald-50/70'
                  : 'border-gray-300 bg-gray-50/70 hover:border-emerald-400 hover:bg-emerald-50/30'
              }`}
            >
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-3">
                <Upload className="w-7 h-7" />
              </div>
              <p className="text-sm font-black text-gray-900">
                Klik untuk memilih file Excel atau tarik & letakkan di sini
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Format yang didukung: <strong>.xlsx</strong> dan <strong>.xls</strong> (Microsoft Excel / Google Sheets Export)
              </p>
              <div className="mt-4">
                <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-xs">
                  <FileSpreadsheet className="w-4 h-4" /> Pilih File Excel (.xlsx / .xls)
                </span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={handleFileInputChange}
                className="hidden"
              />
            </div>

            {/* Excel Column Guide */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-[11px] text-amber-900 space-y-1.5">
              <p className="font-black text-xs">Panduan Format Data Source Excel (.xlsx / .xls):</p>
              <p>
                • <strong>Filter Cabang &amp; Anti-Duplikat Otomatis:</strong> Anda dapat memilih impor <strong>Semua</strong>, <strong>Poomsae Saja</strong>, atau <strong>Speed Kicking Saja</strong>. Peserta yang sudah terdaftar di cabang yang sama akan otomatis dilewati (atlet dengan nama sama di dua cabang berbeda tetap masuk sebagai 2 entri terpisah).
              </p>
              <p>
                • <strong>Kolom Poomsae:</strong> <code>Cabang</code>, <code>Tipe_Poomsae</code> (Recognized/Freestyle), <code>Nama</code> (wajib), <code>Nama_Partner</code> (Pair), <code>Kelompok_Usia</code>, <code>Tingkatan</code> (Prestasi/Pemula), <code>Partisipasi</code> (Individu/Pair), <code>Taegeuk_1</code> (Pemula 1 nama, Prestasi 2 nama), <code>Taegeuk_2</code> (Prestasi), <code>Pool</code> &amp; <code>Urutan</code> (opsional untuk ploting manual Bagan Pemula), <code>Kontingen</code>, <code>Provinsi</code>, <code>Gender</code>, <code>Sabuk</code>, <code>YouTube_URL</code>, <code>YouTube_URL_2</code>.
              </p>
              <p>
                • <strong>Kolom Speed Kicking:</strong> <code>Cabang</code>, <code>Nama</code> (wajib), <code>Kelompok_Usia</code>, <code>Gender</code>, <code>Sabuk</code>, <code>Kontingen</code>, <code>Provinsi</code>, <code>YouTube_URL</code> (tanpa kolom <code>Tingkatan</code>; jika kosong/tidak ada tetap diterima otomatis).
              </p>
              <p>
                • Klik <strong>Unduh Template Excel (.xlsx)</strong> di kanan atas untuk mendapatkan contoh file Excel siap pakai.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3 py-3 flex-1 overflow-y-auto">
            {/* Uploaded Workbook Summary & Sheet Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 p-3 rounded-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-black text-emerald-950">{fileName}</span>
                <Badge variant="outline" className="bg-emerald-600 border-emerald-700 text-white text-[10px] font-bold">
                  Siap Masuk: {prepared.newAthletes.length} Baru
                </Badge>
                {totalSkipped > 0 && (
                  <Badge variant="outline" className="bg-gray-100 border-gray-300 text-gray-700 text-[10px] font-bold">
                    Dilewati (Sudah Ada): {totalSkipped}
                  </Badge>
                )}
                {importBranchFilter !== 'speed_kick' && (
                  <Badge variant="outline" className="bg-red-50 border-red-200 text-[#C8102E] text-[10px] font-bold">
                    Poomsae: {prepared.poomsaeNewCount}/{prepared.poomsaeCount}
                  </Badge>
                )}
                {importBranchFilter !== 'poomsae' && (
                  <Badge variant="outline" className="bg-amber-50 border-amber-300 text-amber-800 text-[10px] font-bold">
                    Speed Kicking: {prepared.speedKickNewCount}/{prepared.speedKickCount}
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {totalSkipped > 0 && (
                  <button
                    type="button"
                    onClick={() => setHideSkippedInPreview((prev) => !prev)}
                    className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                      hideSkippedInPreview
                        ? 'bg-emerald-600 border-emerald-700 text-white'
                        : 'bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                    }`}
                  >
                    {hideSkippedInPreview ? 'Tampilkan Semua Baris' : `Sembunyikan Dilewati (${totalSkipped})`}
                  </button>
                )}
                {sheetNames.length > 1 && (
                  <select
                    value={selectedSheet}
                    onChange={(e) => handleReparse(e.target.value, defaultBranch)}
                    className="h-8 rounded-lg border border-emerald-300 bg-white px-2 text-xs font-bold text-gray-800"
                  >
                    <option value="ALL">Semua Sheet ({sheetNames.length})</option>
                    {sheetNames.map((name) => (
                      <option key={name} value={name}>
                        Sheet: {name}
                      </option>
                    ))}
                  </select>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={resetModalState}
                  className="h-8 text-xs font-bold bg-white"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1" /> Ganti File Excel
                </Button>
              </div>
            </div>

            {prepared.items.length > 0 && prepared.newAthletes.length === 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  Seluruh {prepared.items.length} peserta pada filter cabang ini sudah terdaftar di sistem, sehingga tidak ada data baru yang perlu dimasukkan ulang.
                </span>
              </div>
            )}

            {/* Preview Table */}
            <div className="border border-gray-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-100 text-gray-700 font-bold text-[10px] uppercase sticky top-0">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Status Import</th>
                    <th className="py-2 px-3">Nama Peserta</th>
                    <th className="py-2 px-3">Cabang & Kelas</th>
                    {importBranchFilter !== 'speed_kick' && <th className="py-2 px-3">Tingkatan</th>}
                    <th className="py-2 px-3">Kontingen & Provinsi</th>
                    <th className="py-2 px-3">YouTube URL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {visibleItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={importBranchFilter !== 'speed_kick' ? 7 : 6}
                        className="py-6 text-center text-xs text-gray-500"
                      >
                        Tidak ada baris peserta yang sesuai dengan filter cabang yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    visibleItems.map(({ athlete: a, status }, idx) => {
                      const isSkipped = status !== 'new';
                      return (
                        <tr
                          key={a.id}
                          className={isSkipped ? 'bg-gray-50/80 text-gray-400' : 'hover:bg-gray-50'}
                        >
                          <td className="py-2 px-3 font-semibold text-gray-500">{idx + 1}</td>
                          <td className="py-2 px-3">
                            {status === 'new' ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] font-bold bg-emerald-50 border-emerald-200 text-emerald-700"
                              >
                                Baru
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[10px] font-bold bg-gray-100 border-gray-300 text-gray-600"
                              >
                                {status === 'existing' ? 'Sudah Ada' : 'Duplikat File'}
                              </Badge>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <div className={`font-bold ${isSkipped ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
                              {a.name}
                            </div>
                            {a.athlete2_name && (
                              <span className="text-rose-600 block text-[11px] font-semibold">
                                &amp; {a.athlete2_name} (Pair)
                              </span>
                            )}
                            <span className="text-[10px] text-gray-500">
                              {[a.age_group, a.gender, a.dan_level].filter(Boolean).join(' • ')}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            <Badge
                              variant="outline"
                              className={`text-[10px] uppercase font-black ${
                                a.category_type === 'speed_kick'
                                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                                  : 'border-red-200 bg-red-50 text-[#C8102E]'
                              }`}
                            >
                              {a.category_type === 'speed_kick' ? 'Speed Kicking' : 'Poomsae'}
                            </Badge>
                            <div className="text-[10px] text-gray-500 mt-0.5">{a.category_name}</div>
                          </td>
                          {importBranchFilter !== 'speed_kick' && (
                            <td className="py-2 px-3">
                              {isSpeedKickEntry(a) || !a.level ? (
                                <span className="text-gray-400">—</span>
                              ) : (
                                <div className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <Badge variant="secondary" className="text-[10px] uppercase">
                                      {a.level}
                                    </Badge>
                                    {excelPlotHints[a.id]?.poolHint && (
                                      <Badge variant="outline" className="text-[10px] bg-indigo-50 border-indigo-200 text-indigo-800 font-bold">
                                        {excelPlotHints[a.id]?.poolHint}
                                        {typeof excelPlotHints[a.id]?.orderHint === 'number'
                                          ? ` #${excelPlotHints[a.id]?.orderHint}`
                                          : ''}
                                      </Badge>
                                    )}
                                  </div>
                                  {(a.poomsae_1 || a.poomsae_2) && (
                                    <div className="text-[10px] font-semibold text-gray-600">
                                      {[a.poomsae_1, a.level === 'prestasi' ? a.poomsae_2 : null]
                                        .filter(Boolean)
                                        .join(' • ')}
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                          )}
                          <td className="py-2 px-3 text-gray-600">
                            {a.contingent} ({a.province})
                          </td>
                          <td className="py-2 px-3 text-gray-500 font-mono text-[10px] max-w-[180px]">
                            <div className="truncate">{a.youtube_url || '-'}</div>
                            {a.youtube_url_2 && (
                              <div className="truncate text-[#C8102E]">F2: {a.youtube_url_2}</div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <DialogFooter className="pt-3 border-t border-gray-100 flex items-center justify-between sm:justify-between">
          <Button type="button" variant="outline" size="sm" onClick={handleClose} className="text-xs">
            Batal
          </Button>

          {workbook && (
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={prepared.newAthletes.length === 0}
              onClick={handleCommitImport}
              className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {prepared.newAthletes.length > 0
                ? `Simpan ${prepared.newAthletes.length} Peserta Baru${totalSkipped > 0 ? ` (${totalSkipped} Dilewati)` : ''}`
                : 'Tidak Ada Peserta Baru'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
