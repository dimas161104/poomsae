import * as XLSX from 'xlsx';
import { Athlete, BracketDrawing, Match, TournamentSettings } from '@/types/database';
import { getMatchJudgeScoreBreakdown, groupPrestasiAthletes, groupPemulaByClass, groupSpeedKickAthletes } from '@/lib/bracket-logic';

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates and triggers download of CSV recap file including every judge's score and total average
 */
export function exportMatchesToCSV(
  matches: Match[],
  tournamentName: string,
  filename?: string,
  settings?: TournamentSettings
) {
  const maxJudgeCount = Math.max(
    settings?.judges_per_session === 5 ? 5 : 3,
    ...matches.map((m) => getMatchJudgeScoreBreakdown(m, settings).positions.length)
  );
  const judgeCols = Array.from({ length: maxJudgeCount }, (_, i) => `J${i + 1}`);

  const headers = [
    'No. Partai',
    'Arena',
    'Cabang Lomba',
    'Babak',
    'Kelas / Kategori',
    'Tingkatan',
    'Tipe',
    'Nama Atlet 1',
    'Nama Atlet 2 (Pair)',
    'Kontingen',
    'Provinsi',
    'Status',
    'Poomsae 1 / Target',
    'Poomsae 2',
    ...judgeCols.map((pos) => `Nilai ${pos}`),
    'Jumlah Juri',
    'Nama Juri',
    'Rata-rata Form 1',
    'Rata-rata Form 2',
    'Rata-rata Total Semua Juri',
    'Rata-rata Poin Speed Kick',
  ];

  const rows = matches.map((m) => {
    const breakdown = getMatchJudgeScoreBreakdown(m, settings);
    const judgeScoreCells = judgeCols.map((pos) => {
      const item = breakdown.perJudge.find((j) => j.position === pos);
      if (!item || !item.hasScore) return '-';
      if (breakdown.isSpeedKick) {
        return (item.speedKickPoints ?? 0).toFixed(1);
      }
      if (item.form1Score !== null && item.form2Score !== null) {
        return escapeCsvCell(
          `${(item.combinedScore ?? 0).toFixed(2)} (F1:${item.form1Score.toFixed(2)} / F2:${item.form2Score.toFixed(2)})`
        );
      }
      return (item.combinedScore ?? 0).toFixed(2);
    });
    const judgeNamesText = breakdown.perJudge
      .filter((j) => j.hasScore)
      .map((j) => `${j.position}: ${j.judgeName || '-'}`)
      .join(' | ');

    return [
      m.match_number,
      `Lapangan ${m.arena_code}`,
      m.category_type === 'speed_kick' ? 'SPEED KICKING' : 'POOMSAE',
      m.round.toUpperCase(),
      escapeCsvCell(m.category_name),
      m.category_type === 'speed_kick' ? '-' : m.level ? m.level.toUpperCase() : '-',
      m.participation_type.toUpperCase(),
      escapeCsvCell(m.athlete?.name || '-'),
      escapeCsvCell(m.athlete?.athlete2_name || '-'),
      escapeCsvCell(m.athlete?.contingent || '-'),
      escapeCsvCell(m.athlete?.province || '-'),
      m.status.toUpperCase(),
      escapeCsvCell(m.poomsae_1 || '-'),
      escapeCsvCell(m.poomsae_2 || '-'),
      ...judgeScoreCells,
      breakdown.submittedJudgeCount,
      escapeCsvCell(judgeNamesText || '-'),
      breakdown.form1Average !== null ? breakdown.form1Average.toFixed(2) : '-',
      breakdown.form2Average !== null ? breakdown.form2Average.toFixed(2) : '-',
      breakdown.overallAverage !== null
        ? breakdown.isSpeedKick
          ? breakdown.overallAverage.toFixed(2)
          : breakdown.overallAverage.toFixed(2)
        : '-',
      breakdown.isSpeedKick && breakdown.overallAverage !== null ? breakdown.overallAverage.toFixed(2) : '-',
    ];
  });

  const csvContent =
    '\uFEFF' +
    [
      `"REKAPITULASI HASIL PERTANDINGAN - ${tournamentName.toUpperCase()}"`,
      `"Tanggal Ekspor: ${new Date().toLocaleString('id-ID')}"`,
      '',
      headers.join(','),
      ...rows.map((r) => r.join(',')),
    ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename || `rekap-pertandingan-${Date.now()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Opens a beautifully formatted official print window for PDF export with per-judge scores & total average
 */
export function printRecapSheet(matches: Match[], settings: TournamentSettings, arenaFilter?: string) {
  const filtered =
    arenaFilter && arenaFilter !== 'ALL' ? matches.filter((m) => m.arena_code === arenaFilter) : matches;

  const maxJudgeCount = Math.max(
    settings.judges_per_session === 5 ? 5 : 3,
    ...filtered.map((m) => getMatchJudgeScoreBreakdown(m, settings).positions.length)
  );
  const judgeCols = Array.from({ length: maxJudgeCount }, (_, i) => `J${i + 1}`);

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Pop-up terblokir. Izinkan pop-up untuk mencetak berkas PDF rekap.');
    return;
  }

  const tableRows = filtered
    .map((m, idx) => {
      const breakdown = getMatchJudgeScoreBreakdown(m, settings);
      const judgeCellsHtml = judgeCols
        .map((pos) => {
          const j = breakdown.perJudge.find((item) => item.position === pos);
          if (!j || !j.hasScore) {
            return `<td style="text-align: center; color: #999;">-</td>`;
          }
          const scoreText = breakdown.isSpeedKick
            ? (j.speedKickPoints ?? 0).toFixed(1)
            : (j.combinedScore ?? 0).toFixed(2);
          return `<td style="text-align: center; font-family: monospace;">
            <strong>${scoreText}</strong>
            ${j.judgeName ? `<br/><span style="font-size: 9px; color: #666; font-family: sans-serif;">${escapeHtml(j.judgeName)}</span>` : ''}
          </td>`;
        })
        .join('');

      return `
    <tr>
      <td style="text-align: center; font-weight: bold;">${idx + 1}</td>
      <td style="text-align: center; font-weight: bold;">#${m.match_number}</td>
      <td style="text-align: center;">Lap. ${escapeHtml(m.arena_code)}</td>
      <td>
        <strong>${escapeHtml(m.athlete?.name || '-')}</strong>
        ${m.athlete?.athlete2_name ? `<br/><span style="font-size: 10px; color: #555;">&amp; ${escapeHtml(m.athlete.athlete2_name)}</span>` : ''}
        <br/><span style="font-size: 10px; color: #666;">${escapeHtml(m.athlete?.contingent || '-')} (${escapeHtml(m.athlete?.province || '-')})</span>
      </td>
      <td>
        <span style="font-weight: 600;">${escapeHtml(m.category_name)}</span><br/>
        <span style="font-size: 10px; color: #444;">${escapeHtml([m.category_type === 'speed_kick' ? null : m.level?.toUpperCase(), m.participation_type.toUpperCase(), m.round.toUpperCase()].filter(Boolean).join(' • '))}</span>
      </td>
      ${judgeCellsHtml}
      <td style="text-align: center;">${breakdown.form1Average !== null ? breakdown.form1Average.toFixed(2) : '-'}</td>
      <td style="text-align: center;">${breakdown.form2Average !== null ? breakdown.form2Average.toFixed(2) : '-'}</td>
      <td style="text-align: center; font-size: 12px; font-weight: bold; color: #b91c1c;">
        ${
          breakdown.overallAverage !== null
            ? breakdown.isSpeedKick
              ? `${breakdown.overallAverage.toFixed(2)} pts`
              : breakdown.overallAverage.toFixed(2)
            : '-'
        }
      </td>
      <td style="text-align: center;">
        <span style="font-size: 10px; font-weight: bold; text-transform: uppercase;">${m.status}</span>
      </td>
    </tr>
  `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Rekap Hasil Pertandingan - ${settings.name}</title>
        <style>
          @page { size: A4 landscape; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; font-size: 11px; color: #111; margin: 0; padding: 0; }
          .header { border-bottom: 2px solid #b91c1c; padding-bottom: 8px; margin-bottom: 12px; }
          .header h1 { font-size: 16px; margin: 0; text-transform: uppercase; color: #b91c1c; }
          .header h2 { font-size: 12px; margin: 2px 0 0 0; color: #333; }
          .meta { font-size: 10px; color: #666; margin-top: 4px; display: flex; justify-content: space-between; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th { background-color: #f3f4f6; color: #111; border: 1px solid #d1d5db; padding: 6px 6px; font-size: 10px; text-transform: uppercase; }
          td { border: 1px solid #e5e7eb; padding: 5px 6px; }
          .footer { margin-top: 30px; display: flex; justify-content: space-between; page-break-inside: avoid; }
          .signature-box { width: 200px; text-align: center; }
          .signature-line { margin-top: 55px; border-bottom: 1px solid #000; }
          @media print {
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="no-print" style="background: #fee2e2; padding: 10px; text-align: center; margin-bottom: 15px; border-radius: 8px;">
          <button onclick="window.print()" style="background: #b91c1c; color: white; border: none; padding: 8px 20px; font-weight: bold; border-radius: 6px; cursor: pointer; margin-right: 10px;">
            🖨️ Cetak / Simpan PDF
          </button>
          <span style="font-size: 11px; color: #991b1b; font-weight: 600;">(Pilih "Save as PDF" / "Simpan sebagai PDF" pada opsi printer untuk mengunduh file PDF)</span>
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 500);
          };
        </script>

        <div class="header">
          <h1>${settings.name}</h1>
          <h2>LEMBAR RESMI REKAPITULASI HASIL PENILAIAN POOMSAE & SPEED KICKING</h2>
          <div class="meta">
            <span>Standar Penjurian: World Taekwondo Federation (WT) • PBTI</span>
            <span>Waktu Cetak: ${new Date().toLocaleString('id-ID')}</span>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 28px;">No</th>
              <th style="width: 48px;">Partai</th>
              <th style="width: 55px;">Arena</th>
              <th>Nama Atlet & Kontingen</th>
              <th>Kategori Pertandingan</th>
              ${judgeCols.map((pos) => `<th style="width: 58px;">${pos}</th>`).join('')}
              <th style="width: 52px;">Form 1</th>
              <th style="width: 52px;">Form 2</th>
              <th style="width: 64px;">Rata-rata</th>
              <th style="width: 60px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>

        <div class="footer">
          <div class="signature-box">
            <p>Mengetahui,<br/><strong>Ketua Pertandingan</strong></p>
            <div class="signature-line"></div>
            <p style="margin-top: 4px; font-size: 10px;">NIP / ID PBTI: .....................</p>
          </div>
          <div class="signature-box">
            <p>Disahkan oleh,<br/><strong>Ketua Dewan Perwasitan</strong></p>
            <div class="signature-line"></div>
            <p style="margin-top: 4px; font-size: 10px;">IR-Ref ID: ..........................</p>
          </div>
        </div>
      </body>
    </html>
  `;

  printWindow.document.write(html);
  printWindow.document.close();
}

/**
 * Generates and triggers download of Excel (.xlsx) file for athlete verification data
 */
export function exportAthletesToExcel(athletesToExport: Athlete[], filename = 'data-verifikasi-atlet.xlsx') {
  const data = athletesToExport.map((a, idx) => ({
    'No': idx + 1,
    'ID Bagan': a.idbagan || '-',
    'Nama Lengkap': a.name || '-',
    'Partner Pair (Atlet 2)': a.athlete2_name || '-',
    'Cabang Lomba': a.category_type === 'speed_kick' ? 'Speed Kicking' : 'Poomsae',
    'Tingkatan': a.level ? a.level.toUpperCase() : '-',
    'Tipe Partisipasi': a.participation_type ? a.participation_type.toUpperCase() : 'INDIVIDU',
    'Kelompok Umur': a.age_group || '-',
    'Gender': a.gender || '-',
    'Tingkatan Sabuk': a.dan_level || '-',
    'Kontingen': a.contingent || '-',
    'Provinsi': a.province || '-',
    'Status Verifikasi': a.verification_status ? a.verification_status.toUpperCase() : '-',
    'Poomsae / Gerakan 1': a.poomsae_1 || '-',
    'Poomsae / Gerakan 2': a.poomsae_2 || '-',
    'Link YouTube 1': a.youtube_url || '-',
    'Link YouTube 2': a.youtube_url_2 || '-',
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Verifikasi Atlet');
  XLSX.writeFile(workbook, filename);
}

/**
 * Generates and triggers download of Excel (.xlsx) file for all tournament bracket drawings (Prestasi, Pemula, Speed Kicking)
 */
export function exportBracketsToExcel(
  athletes: Athlete[],
  drawings: Record<string, BracketDrawing>,
  filename = `data-bagan-pertandingan-${Date.now()}.xlsx`
) {
  const workbook = XLSX.utils.book_new();

  // 1. Bagan Prestasi Sheet
  const prestasiClasses = groupPrestasiAthletes(athletes, drawings);
  const prestasiRows: Record<string, string | number>[] = [];
  let pIdx = 1;
  for (const cls of prestasiClasses) {
    cls.athletes.forEach((ath, athIdx) => {
      prestasiRows.push({
        'No': pIdx++,
        'ID Bagan': ath.idbagan || '-',
        'Kelas / Kategori': cls.className,
        'Tipe Poomsae': cls.poomsaeType,
        'Urutan Tampil': athIdx + 1,
        'Nama Atlet': ath.name || '-',
        'Partner Pair': ath.athlete2_name || '-',
        'Gender': cls.gender,
        'Kelompok Umur': cls.ageGroup,
        'Kontingen': ath.contingent || '-',
        'Provinsi': ath.province || '-',
        'Status Drawing': cls.isDrawn ? 'Sudah Di-drawing' : 'Belum Di-drawing',
      });
    });
  }
  const prestasiSheet = XLSX.utils.json_to_sheet(prestasiRows);
  XLSX.utils.book_append_sheet(workbook, prestasiSheet, 'Bagan Prestasi');

  // 2. Bagan Pemula Sheet
  const pemulaClasses = groupPemulaByClass(athletes, drawings, 3);
  const pemulaRows: Record<string, string | number>[] = [];
  let pemIdx = 1;
  for (const cls of pemulaClasses) {
    cls.pools.forEach((pool) => {
      pool.athletes.forEach((ath, aIdx) => {
        pemulaRows.push({
          'No': pemIdx++,
          'Pool': pool.poolCode,
          'ID Bagan': ath.idbagan || '-',
          'Kelas / Kategori': cls.className,
          'Nama Pool': pool.groupName,
          'Urutan Tampil': aIdx + 1,
          'Nama Atlet': ath.name || '-',
          'Partner Pair': ath.athlete2_name || '-',
          'Gender': cls.gender,
          'Kelompok Umur': cls.ageGroup,
          'Kontingen': ath.contingent || '-',
          'Provinsi': ath.province || '-',
          'Status Drawing': cls.isDrawn ? 'Sudah Di-drawing' : 'Belum Di-drawing',
        });
      });
    });
  }
  const pemulaSheet = XLSX.utils.json_to_sheet(pemulaRows);
  XLSX.utils.book_append_sheet(workbook, pemulaSheet, 'Bagan Pemula');

  // 3. Bagan Speed Kicking Sheet
  const speedClasses = groupSpeedKickAthletes(athletes, drawings, 3);
  const speedRows: Record<string, string | number>[] = [];
  let sIdx = 1;
  for (const cls of speedClasses) {
    cls.pools.forEach((pool) => {
      pool.athletes.forEach((ath, aIdx) => {
        speedRows.push({
          'No': sIdx++,
          'Pool': pool.poolCode,
          'ID Bagan': ath.idbagan || '-',
          'Kelas / Kategori': cls.className,
          'Nama Pool': pool.groupName,
          'Urutan Tampil': aIdx + 1,
          'Nama Atlet': ath.name || '-',
          'Partner Pair': ath.athlete2_name || '-',
          'Gender': cls.gender,
          'Kelompok Umur': cls.ageGroup,
          'Kontingen': ath.contingent || '-',
          'Provinsi': ath.province || '-',
          'Status Drawing': cls.isDrawn ? 'Sudah Di-drawing' : 'Belum Di-drawing',
        });
      });
    });
  }
  const speedSheet = XLSX.utils.json_to_sheet(speedRows);
  XLSX.utils.book_append_sheet(workbook, speedSheet, 'Bagan Speed Kicking');

  XLSX.writeFile(workbook, filename);
}

/**
 * Generates and triggers download of Excel (.xlsx) file for winner recap grouped by ID Bagan
 */
export function exportIdBaganRecapToExcel(
  matches: Match[],
  settings: TournamentSettings,
  filename = `rekap-juara-idbagan-${Date.now()}.xlsx`,
  arenaFilter?: string
) {
  const filtered = arenaFilter && arenaFilter !== 'ALL' ? matches.filter(m => m.arena_code === arenaFilter) : matches;
  const baganMap = new Map<string, { idbagan: string; className: string; entries: { athlete: Athlete; score: number; match: Match }[] }>();

  filtered.forEach(m => {
    if (m.status !== 'selesai' && (m.final_score ?? 0) <= 0 && (m.speed_kick_total_points ?? 0) <= 0) return;
    const ath = m.athlete;
    if (!ath) return;
    const key = (ath.idbagan || m.group_name || m.category_name || 'Umum').trim();
    const className = ath.category_name || m.group_name || key;
    const score = m.final_score ?? m.speed_kick_total_points ?? getMatchJudgeScoreBreakdown(m, settings).overallAverage ?? 0;
    
    if (!baganMap.has(key)) {
      baganMap.set(key, { idbagan: key, className, entries: [] });
    }
    baganMap.get(key)!.entries.push({ athlete: ath, score, match: m });
  });

  const rows: Record<string, string | number>[] = [];
  let globalRank = 1;

  baganMap.forEach((b) => {
    const sortedEntries = [...b.entries].sort((x, y) => y.score - x.score);
    sortedEntries.forEach((entry, rIdx) => {
      const rank = rIdx + 1;
      const medal = rank === 1 ? 'Emas (Juara 1)' : rank === 2 ? 'Perak (Juara 2)' : rank === 3 ? 'Perunggu (Juara 3)' : `Juara ${rank}`;
      rows.push({
        'No': globalRank++,
        'ID Bagan': b.idbagan,
        'Kelas / Kategori': b.className,
        'Peringkat / Medali': medal,
        'Nama Atlet': entry.athlete.name || '-',
        'Partner Pair': entry.athlete.athlete2_name || '-',
        'Kontingen': entry.athlete.contingent || '-',
        'Provinsi': entry.athlete.province || '-',
        'Skor Akhir': Number(entry.score.toFixed(3)),
      });
    });
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Juara ID Bagan');
  XLSX.writeFile(workbook, filename);
}

/**
 * Opens a formatted official print window for PDF export of winner recap grouped by ID Bagan
 */
export function printIdBaganRecapSheet(matches: Match[], settings: TournamentSettings, arenaFilter?: string) {
  const filtered = arenaFilter && arenaFilter !== 'ALL' ? matches.filter(m => m.arena_code === arenaFilter) : matches;
  const baganMap = new Map<string, { idbagan: string; className: string; entries: { athlete: Athlete; score: number; match: Match }[] }>();

  filtered.forEach(m => {
    if (m.status !== 'selesai' && (m.final_score ?? 0) <= 0 && (m.speed_kick_total_points ?? 0) <= 0) return;
    const ath = m.athlete;
    if (!ath) return;
    const key = (ath.idbagan || m.group_name || m.category_name || 'Umum').trim();
    const className = ath.category_name || m.group_name || key;
    const score = m.final_score ?? m.speed_kick_total_points ?? getMatchJudgeScoreBreakdown(m, settings).overallAverage ?? 0;
    
    if (!baganMap.has(key)) {
      baganMap.set(key, { idbagan: key, className, entries: [] });
    }
    baganMap.get(key)!.entries.push({ athlete: ath, score, match: m });
  });

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Pop-up terblokir. Izinkan pop-up untuk mencetak berkas PDF rekap juara.');
    return;
  }

  let sectionsHtml = '';
  baganMap.forEach((b) => {
    const sortedEntries = [...b.entries].sort((x, y) => y.score - x.score);
    const rowsHtml = sortedEntries.map((entry, rIdx) => {
      const rank = rIdx + 1;
      const medalName = rank === 1 ? '🥇 EMAS (Juara 1)' : rank === 2 ? '🥈 PERAK (Juara 2)' : rank === 3 ? '🥉 PERUNGGU (Juara 3)' : `Juara ${rank}`;
      const medalBg = rank === 1 ? '#fef08a' : rank === 2 ? '#e2e8f0' : rank === 3 ? '#fed7aa' : '#f3f4f6';
      return `
        <tr style="background-color: ${medalBg};">
          <td style="text-align: center; font-weight: bold;">${rank}</td>
          <td>
            <strong>${escapeHtml(entry.athlete.name || '-')}</strong>
            ${entry.athlete.athlete2_name ? ` &amp; ${escapeHtml(entry.athlete.athlete2_name)}` : ''}
            <br/><span style="font-size: 9px; color: #555;">${escapeHtml(entry.athlete.contingent || '-')} (${escapeHtml(entry.athlete.province || '-')})</span>
          </td>
          <td style="text-align: center; font-weight: bold;">${medalName}</td>
          <td style="text-align: center; font-family: monospace; font-weight: bold; color: #b91c1c;">${entry.score.toFixed(3)} pts</td>
        </tr>
      `;
    }).join('');

    sectionsHtml += `
      <div style="margin-bottom: 20px; page-break-inside: avoid;">
        <div style="background: #1e293b; color: white; padding: 6px 10px; font-weight: bold; font-size: 11px; display: flex; justify-content: space-between; border-radius: 4px 4px 0 0;">
          <span>ID Bagan: ${escapeHtml(b.idbagan)} - ${escapeHtml(b.className)}</span>
          <span>${sortedEntries.length} Atlet</span>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 40px; text-align: center;">Rank</th>
              <th>Nama Atlet & Kontingen</th>
              <th style="width: 150px; text-align: center;">Medali / Gelar</th>
              <th style="width: 90px; text-align: center;">Skor Akhir</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
  });

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Rekap Juara Berdasarkan ID Bagan - ${settings.name}</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; font-size: 11px; color: #111; margin: 0; padding: 0; }
          .header { border-bottom: 2px solid #b91c1c; padding-bottom: 8px; margin-bottom: 15px; }
          .header h1 { font-size: 15px; margin: 0; text-transform: uppercase; color: #b91c1c; }
          .header h2 { font-size: 11px; margin: 2px 0 0 0; color: #333; }
          .meta { font-size: 10px; color: #666; margin-top: 4px; display: flex; justify-content: space-between; }
          table { width: 100%; border-collapse: collapse; }
          th { background-color: #f3f4f6; color: #111; border: 1px solid #d1d5db; padding: 5px 8px; font-size: 10px; text-transform: uppercase; }
          td { border: 1px solid #e5e7eb; padding: 5px 8px; }
          .footer { margin-top: 30px; display: flex; justify-content: space-between; page-break-inside: avoid; }
          .signature-box { width: 180px; text-align: center; }
          .signature-line { margin-top: 50px; border-bottom: 1px solid #000; }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="no-print" style="background: #fee2e2; padding: 10px; text-align: center; margin-bottom: 15px; border-radius: 8px;">
          <button onclick="window.print()" style="background: #b91c1c; color: white; border: none; padding: 8px 20px; font-weight: bold; border-radius: 6px; cursor: pointer; margin-right: 10px;">
            🖨️ Cetak / Simpan PDF
          </button>
          <span style="font-size: 11px; color: #991b1b; font-weight: 600;">(Pilih "Save as PDF" / "Simpan sebagai PDF" pada opsi printer untuk mengunduh file PDF)</span>
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 500);
          };
        </script>

        <div class="header">
          <h1>${settings.name}</h1>
          <h2>REKAPITULASI JUARA (EMAS, PERAK, PERUNGGU) BERDASARKAN ID BAGAN</h2>
          <div class="meta">
            <span>Standar Penjurian: World Taekwondo Federation (WT) • PBTI</span>
            <span>Waktu Cetak: ${new Date().toLocaleString('id-ID')}</span>
          </div>
        </div>

        ${sectionsHtml || '<p>Belum ada data rekap juara.</p>'}

        <div class="footer">
          <div class="signature-box">
            <p>Mengetahui,<br/><strong>Ketua Pertandingan</strong></p>
            <div class="signature-line"></div>
            <p style="margin-top: 4px; font-size: 10px;">NIP / ID PBTI: .....................</p>
          </div>
          <div class="signature-box">
            <p>Disahkan oleh,<br/><strong>Technical Delegate (TD)</strong></p>
            <div class="signature-line"></div>
            <p style="margin-top: 4px; font-size: 10px;">TD ID / PBTI: ..........................</p>
          </div>
        </div>
      </body>
    </html>
  `;

  printWindow.document.write(html);
  printWindow.document.close();
}


