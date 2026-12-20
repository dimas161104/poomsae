'use client';

import React, { useState } from 'react';
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter 
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Athlete, Match, TournamentSettings } from '@/types/database';
import { getActiveArenaCodes } from '@/lib/utils';
import { getMatchJudgeScoreBreakdown } from '@/lib/bracket-logic';
import { exportMatchesToCSV, printRecapSheet, exportIdBaganRecapToExcel, printIdBaganRecapSheet } from '@/lib/export-utils';
import { FileSpreadsheet, Printer, Search, Trophy, X } from 'lucide-react';
import { Input } from '@/components/ui/input';

interface RecapModalProps {
  isOpen: boolean;
  onClose: () => void;
  matches: Match[];
  settings: TournamentSettings;
}

export function RecapModal({ isOpen, onClose, matches, settings }: RecapModalProps) {
  const [selectedArena, setSelectedArena] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'matches' | 'idbagan'>('matches');

  const filteredMatches = matches.filter(m => {
    if (m.status !== 'selesai' || ((m.final_score ?? 0) <= 0 && (m.speed_kick_total_points ?? 0) <= 0)) return false;
    if (selectedArena !== 'ALL' && m.arena_code !== selectedArena) return false;
    if (selectedCategory === 'poomsae' && m.category_type === 'speed_kick') return false;
    if (selectedCategory === 'speed_kick' && m.category_type !== 'speed_kick') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const name1 = m.athlete?.name?.toLowerCase() || '';
      const name2 = m.athlete?.athlete2_name?.toLowerCase() || '';
      const contingent = m.athlete?.contingent?.toLowerCase() || '';
      if (!name1.includes(q) && !name2.includes(q) && !contingent.includes(q)) return false;
    }
    return true;
  });

  // Sort completed matches by final score descending
  const sortedMatches = [...filteredMatches].sort((a, b) => (b.final_score ?? 0) - (a.final_score ?? 0));
  const maxJudgeCount = Math.max(
    settings.judges_per_session === 5 ? 5 : 3,
    ...sortedMatches.map((m) => getMatchJudgeScoreBreakdown(m, settings).positions.length)
  );
  const judgeCols = Array.from({ length: maxJudgeCount }, (_, i) => `J${i + 1}`);

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col p-6 rounded-3xl">
        <DialogHeader className="pb-3 border-b border-gray-100">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-50 text-[#C8102E] flex items-center justify-center font-bold">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-black text-gray-900">
                  Rekapitulasi Hasil Kejuaraan & Ekspor
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500">
                  {settings.name} • Rincian skor tiap juri & rata-rata total • Ekspor CSV & cetak PDF
                </DialogDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {viewMode === 'idbagan' ? (
                <>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => exportIdBaganRecapToExcel(matches, settings, undefined, selectedArena)}
                    className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Excel Juara Bagan
                  </Button>
                  <Button 
                    variant="default" 
                    size="sm" 
                    onClick={() => printIdBaganRecapSheet(matches, settings, selectedArena)}
                    className="text-xs font-bold gap-1.5 bg-[#C8102E] hover:bg-[#9B0C23]"
                  >
                    <Printer className="w-4 h-4" /> Cetak PDF Juara Bagan
                  </Button>
                </>
              ) : (
                <>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => exportMatchesToCSV(sortedMatches, settings.name, undefined, settings)}
                    className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Unduh CSV
                  </Button>
                  <Button 
                    variant="default" 
                    size="sm" 
                    onClick={() => printRecapSheet(sortedMatches, settings, selectedArena)}
                    className="text-xs font-bold gap-1.5 bg-[#C8102E] hover:bg-[#9B0C23]"
                  >
                    <Printer className="w-4 h-4" /> Cetak / Unduh PDF
                  </Button>
                </>
              )}
            </div>
          </div>
        </DialogHeader>

        {/* Filters */}
        <div className="py-3 grid grid-cols-1 md:grid-cols-3 gap-3 border-b border-gray-100">
          <div className="relative">
            <Input 
              icon={<Search className="w-4 h-4 text-gray-400" />}
              placeholder="Cari nama atlet / kontingen..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="text-xs h-9"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-gray-500 whitespace-nowrap">Arena:</span>
            <div className="flex gap-1">
              {(['ALL', ...getActiveArenaCodes(settings.arena_count)] as string[]).map(code => (
                <button
                  key={code}
                  onClick={() => setSelectedArena(code)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    selectedArena === code ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {code === 'ALL' ? 'Semua' : `Lap ${code}`}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-gray-500 whitespace-nowrap">Cabang:</span>
            <div className="flex gap-1">
              {[
                { id: 'ALL', label: 'Semua' },
                { id: 'poomsae', label: 'Poomsae' },
                { id: 'speed_kick', label: 'Speed Kicking' }
              ].map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    selectedCategory === cat.id ? 'bg-[#C8102E] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* View Mode Switcher */}
        <div className="py-2.5 px-4 bg-gray-50 border-b border-gray-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setViewMode('matches')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                viewMode === 'matches' ? 'bg-[#C8102E] text-white shadow-xs' : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
              }`}
            >
              Rincian Daftar Partai ({sortedMatches.length})
            </button>
            <button
              onClick={() => setViewMode('idbagan')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                viewMode === 'idbagan' ? 'bg-[#C8102E] text-white shadow-xs' : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
              }`}
            >
              Rekap Juara Berdasarkan ID Bagan
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-auto py-2">
          {viewMode === 'idbagan' ? (
            (() => {
              const baganMap = new Map<string, { idbagan: string; className: string; entries: { athlete: Athlete; score: number; match: Match }[] }>();

              matches.forEach(m => {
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

              const baganList = Array.from(baganMap.values()).map(b => {
                const sortedEntries = [...b.entries].sort((x, y) => y.score - x.score);
                return { ...b, sortedEntries };
              });

              if (baganList.length === 0) {
                return (
                  <div className="text-center py-12 text-gray-400 text-xs">
                    Belum ada data rekap juara berdasar ID Bagan yang selesai dinilai.
                  </div>
                );
              }

              return (
                <div className="p-4 space-y-4">
                  {baganList.map((b) => (
                    <div key={b.idbagan} className="bg-white rounded-2xl border-2 border-gray-200 overflow-hidden shadow-xs">
                      <div className="bg-gray-50 px-4 py-3 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge className="bg-[#C8102E] text-white text-xs font-black px-2.5 py-0.5">
                            ID Bagan: {b.idbagan}
                          </Badge>
                          <span className="font-extrabold text-xs text-gray-900">{b.className}</span>
                        </div>
                        <span className="text-[11px] font-bold text-gray-500">{b.sortedEntries.length} Atlet Terdata</span>
                      </div>
                      <div className="divide-y divide-gray-100">
                        {b.sortedEntries.map((entry, rIdx) => {
                          const rank = rIdx + 1;
                          return (
                            <div key={entry.athlete.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-gray-50 transition-colors">
                              <div className="flex items-center gap-3">
                                <span className={`w-7 h-7 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${
                                  rank === 1 ? 'bg-amber-400 text-amber-950 shadow-xs' :
                                  rank === 2 ? 'bg-slate-300 text-slate-900 shadow-xs' :
                                  rank === 3 ? 'bg-amber-700 text-white shadow-xs' : 'bg-gray-100 text-gray-700'
                                }`}>
                                  {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank}
                                </span>
                                <div>
                                  <div className="font-bold text-gray-900 text-xs">
                                    {entry.athlete.name}
                                    {entry.athlete.athlete2_name ? ` & ${entry.athlete.athlete2_name}` : ''}
                                  </div>
                                  <div className="text-[10px] text-gray-500">{entry.athlete.contingent} ({entry.athlete.province})</div>
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="text-right font-mono font-black text-xs text-[#C8102E]">
                                  {entry.score.toFixed(3)} pts
                                </div>
                                <Badge className={`text-[10px] font-black ${
                                  rank === 1 ? 'bg-amber-400 text-amber-950' :
                                  rank === 2 ? 'bg-slate-200 text-slate-800' :
                                  rank === 3 ? 'bg-amber-700 text-white' : 'bg-gray-100 text-gray-700'
                                }`}>
                                  {rank === 1 ? 'Juara 1 • Emas' : rank === 2 ? 'Juara 2 • Perak' : rank === 3 ? 'Juara 3 • Perunggu' : `Juara ${rank}`}
                                </Badge>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()
          ) : sortedMatches.length === 0 ? (
            <div className="text-center py-12 text-gray-400 text-xs">
              Tidak ada data pertandingan yang cocok dengan filter yang dipilih.
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/50 text-gray-600 font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">Rank</th>
                  <th className="py-2.5 px-3">Partai</th>
                  <th className="py-2.5 px-3">Atlet / Tim</th>
                  <th className="py-2.5 px-3">Kategori & Babak</th>
                  {judgeCols.map((pos) => (
                    <th key={pos} className="py-2.5 px-2 text-center">{pos}</th>
                  ))}
                  <th className="py-2.5 px-3 text-center">Form 1</th>
                  <th className="py-2.5 px-3 text-center">Form 2</th>
                  <th className="py-2.5 px-3 text-center">Rata-rata</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sortedMatches.map((m, idx) => {
                  const breakdown = getMatchJudgeScoreBreakdown(m, settings);
                  return (
                    <tr key={m.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="py-3 px-3 font-black text-gray-900">
                        {idx === 0 && <span className="inline-block px-1.5 py-0.5 rounded bg-amber-400 text-amber-950 text-[10px] mr-1">🥇 1</span>}
                        {idx === 1 && <span className="inline-block px-1.5 py-0.5 rounded bg-slate-300 text-slate-800 text-[10px] mr-1">🥈 2</span>}
                        {idx === 2 && <span className="inline-block px-1.5 py-0.5 rounded bg-amber-700 text-white text-[10px] mr-1">🥉 3</span>}
                        {idx > 2 && idx + 1}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold bg-gray-100 px-2 py-0.5 rounded text-[11px]">
                          #{m.match_number}
                        </span>
                        <span className="text-[10px] text-gray-500 block mt-0.5">Lap {m.arena_code}</span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-gray-900">{m.athlete?.name}</div>
                        {m.athlete?.athlete2_name && (
                          <div className="text-[11px] font-semibold text-rose-600">
                            & {m.athlete.athlete2_name} <span className="text-[9px] bg-rose-50 text-rose-700 px-1 rounded">(Pair)</span>
                          </div>
                        )}
                        <div className="text-[10px] text-gray-500">{m.athlete?.contingent} ({m.athlete?.province})</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-gray-800">{m.category_name}</div>
                        <div className="flex gap-1 mt-0.5">
                          {m.category_type !== 'speed_kick' && m.level && (
                            <Badge variant="outline" className="text-[9px] uppercase px-1 py-0">{m.level}</Badge>
                          )}
                          <Badge variant="secondary" className="text-[9px] uppercase px-1 py-0">{m.round}</Badge>
                        </div>
                      </td>
                      {judgeCols.map((pos) => {
                        const j = breakdown.perJudge.find((item) => item.position === pos);
                        if (!j || !j.hasScore) {
                          return (
                            <td key={pos} className="py-3 px-2 text-center font-mono text-gray-300">-</td>
                          );
                        }
                        return (
                          <td
                            key={pos}
                            className="py-3 px-2 text-center font-mono"
                            title={j.judgeName ? `${pos}: ${j.judgeName}` : pos}
                          >
                            <div className="font-bold text-gray-800">
                              {breakdown.isSpeedKick
                                ? `${(j.speedKickPoints ?? 0).toFixed(1)}`
                                : (j.combinedScore ?? 0).toFixed(2)}
                            </div>
                            {j.judgeName && (
                              <div className="text-[9px] text-gray-400 truncate max-w-[68px] mx-auto font-sans">
                                {j.judgeName}
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-3 px-3 text-center font-mono">
                        {breakdown.form1Average !== null ? breakdown.form1Average.toFixed(2) : '-'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono">
                        {breakdown.form2Average !== null ? breakdown.form2Average.toFixed(2) : '-'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-black text-sm text-[#C8102E]">
                        {breakdown.overallAverage !== null
                          ? breakdown.isSpeedKick
                            ? `${breakdown.overallAverage.toFixed(2)} pts`
                            : breakdown.overallAverage.toFixed(2)
                          : '-'}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <Badge variant={m.status === 'selesai' ? 'success' : m.status === 'aktif' ? 'default' : 'secondary'} className="text-[10px] uppercase">
                          {m.status}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <DialogFooter className="pt-3 border-t border-gray-100 flex items-center justify-between sm:justify-between">
          <span className="text-xs text-gray-500">
            Total {sortedMatches.length} partai tercatat
          </span>
          <Button variant="outline" size="sm" onClick={onClose} className="text-xs">
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
