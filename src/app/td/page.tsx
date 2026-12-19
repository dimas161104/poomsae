'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  LogOut,
  Maximize2,
  PieChart,
  Play,
  Printer,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Tv,
  Users,
  Video,
  AlertTriangle,
  ChevronRight,
  TrendingUp,
  Radio,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { RoleGuard } from '@/components/shared/role-guard';
import { MiniMediaPreview } from '@/components/shared/mini-media-preview';
import { RecapModal } from '@/components/shared/recap-modal';
import { dbService } from '@/lib/db-service';
import { clearAllSessions, getRoleSession } from '@/lib/session';
import { Athlete, Judge, Match, TournamentSettings } from '@/types/database';
import {
  calculateMatchFinalScore,
  getMatchJudgeScoreBreakdown,
  getPoomsaeStyle,
  isFreestyleMatch,
  isPrestasiTwoVideoTarget,
  resolveJudgeVideoConfig,
} from '@/lib/bracket-logic';
import { exportMatchesToCSV, printRecapSheet } from '@/lib/export-utils';
import { getActiveArenaCodes, getYouTubeEmbedUrl, type ArenaCode } from '@/lib/utils';

type TDTab = 'statistik' | 'hasil' | 'media' | 'video';

export default function TechnicalDelegatePage() {
  return (
    <RoleGuard requiredRole="td">
      <TechnicalDelegateDashboard />
    </RoleGuard>
  );
}

function TechnicalDelegateDashboard() {
  const router = useRouter();

  // Core Data State
  const [settings, setSettings] = useState<TournamentSettings>(() => dbService.getSettings());
  const [matches, setMatches] = useState<Match[]>([]);
  const [athletesList, setAthletesList] = useState<Athlete[]>([]);
  const [judgesList, setJudgesList] = useState<Judge[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  // Navigation State
  const [activeTab, setActiveTab] = useState<TDTab>('statistik');
  const [selectedArenaFilter, setSelectedArenaFilter] = useState<string>('ALL');
  const [isRecapModalOpen, setIsRecapModalOpen] = useState(false);

  // Filters for Statistik & Hasil
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'poomsae' | 'freestyle' | 'speed_kick'>('ALL');
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'prestasi' | 'pemula'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'completed' | 'ongoing' | 'pending'>('ALL');

  // Media Tab State
  const [selectedMediaArena, setSelectedMediaArena] = useState<ArenaCode>('A');
  const [mediaViewMode, setMediaViewMode] = useState<'single' | 'grid'>('single');

  // Video Penilaian Tab State
  const [selectedVideoMatchId, setSelectedVideoMatchId] = useState<string>('');
  const [activeVideoFormTab, setActiveVideoFormTab] = useState<1 | 2>(1);
  const [tdNotes, setTdNotes] = useState<Record<string, string>>({});
  const [tdApprovedMatches, setTdApprovedMatches] = useState<Record<string, boolean>>({});

  const activeArenas = getActiveArenaCodes(settings.arena_count);
  const tdSession = getRoleSession('td') || getRoleSession('juri');
  const tdName = tdSession && 'name' in tdSession ? tdSession.name : 'Technical Delegate';

  // Real-time synchronization
  useEffect(() => {
    const handleSync = () => {
      setSettings(dbService.getSettings());
      setMatches(dbService.getMatches());
      setAthletesList(dbService.getAthletes());
      setJudgesList(dbService.getJudges());
    };

    handleSync();
    const unsub = dbService.subscribe(handleSync);
    return () => unsub();
  }, []);

  // Load saved TD notes from localStorage
  useEffect(() => {
    try {
      const savedNotes = localStorage.getItem('poomsae_td_notes');
      if (savedNotes) setTdNotes(JSON.parse(savedNotes));
      const savedApproved = localStorage.getItem('poomsae_td_approved');
      if (savedApproved) setTdApprovedMatches(JSON.parse(savedApproved));
    } catch {}
  }, []);

  const handleSaveTdNote = (matchId: string, note: string) => {
    const updated = { ...tdNotes, [matchId]: note };
    setTdNotes(updated);
    try {
      localStorage.setItem('poomsae_td_notes', JSON.stringify(updated));
    } catch {}
  };

  const handleToggleTdApproval = (matchId: string) => {
    const updated = { ...tdApprovedMatches, [matchId]: !tdApprovedMatches[matchId] };
    setTdApprovedMatches(updated);
    try {
      localStorage.setItem('poomsae_td_approved', JSON.stringify(updated));
    } catch {}
  };

  const handleLogout = () => {
    clearAllSessions();
    router.replace('/login');
  };

  const handleManualRefresh = () => {
    setIsSyncing(true);
    setSettings(dbService.getSettings());
    setMatches(dbService.getMatches());
    setAthletesList(dbService.getAthletes());
    setJudgesList(dbService.getJudges());
    setTimeout(() => setIsSyncing(false), 500);
  };

  // ==========================================
  // 1. STATISTIK PERHITUNGAN
  // ==========================================
  const stats = useMemo(() => {
    const totalAthletes = athletesList.length;
    const verifiedAthletes = athletesList.filter((a) => a.verification_status === 'terverifikasi').length;
    const pendingAthletes = totalAthletes - verifiedAthletes;

    const prestasiAthletes = athletesList.filter(
      (a) => a.level === 'prestasi' && a.category_type !== 'speed_kick'
    ).length;
    const pemulaAthletes = athletesList.filter(
      (a) => a.level === 'pemula' || a.category_type === 'festival'
    ).length;
    const speedKickAthletes = athletesList.filter(
      (a) => a.category_type === 'speed_kick'
    ).length;
    const freestyleAthletes = athletesList.filter((a) => isFreestyleMatch(undefined, a)).length;
    const recognizedAthletes = prestasiAthletes + pemulaAthletes - freestyleAthletes;

    const putraCount = athletesList.filter((a) => a.gender === 'Putra').length;
    const putriCount = athletesList.filter((a) => a.gender === 'Putri').length;
    const pairCount = athletesList.filter(
      (a) => a.participation_type === 'pair' || a.gender === 'Campuran'
    ).length;

    // Contingents aggregation
    const contingentMap: Record<string, number> = {};
    athletesList.forEach((a) => {
      const c = (a.contingent || 'Independen').trim();
      contingentMap[c] = (contingentMap[c] || 0) + 1;
    });
    const uniqueContingents = Object.keys(contingentMap).length;
    const topContingents = Object.entries(contingentMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    // Match metrics
    const totalMatches = matches.length;
    const completedMatches = matches.filter((m) => m.status === 'selesai' || m.final_score !== null).length;
    const activeMatches = matches.filter((m) => m.is_current || m.status === 'aktif').length;

    return {
      totalAthletes,
      verifiedAthletes,
      pendingAthletes,
      prestasiAthletes,
      pemulaAthletes,
      speedKickAthletes,
      freestyleAthletes,
      recognizedAthletes: Math.max(0, recognizedAthletes),
      putraCount,
      putriCount,
      pairCount,
      uniqueContingents,
      topContingents,
      totalMatches,
      completedMatches,
      activeMatches,
    };
  }, [athletesList, matches]);

  // Filtered Athletes Directory
  const filteredAthletes = useMemo(() => {
    return athletesList.filter((a) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const n1 = (a.name || '').toLowerCase();
        const n2 = (a.athlete2_name || '').toLowerCase();
        const c = (a.contingent || '').toLowerCase();
        const cat = (a.category_name || '').toLowerCase();
        if (!n1.includes(q) && !n2.includes(q) && !c.includes(q) && !cat.includes(q)) {
          return false;
        }
      }

      if (levelFilter === 'prestasi' && a.level !== 'prestasi') return false;
      if (levelFilter === 'pemula' && a.level !== 'pemula' && a.category_type !== 'festival') return false;

      if (categoryFilter === 'speed_kick' && a.category_type !== 'speed_kick') return false;
      if (categoryFilter === 'freestyle' && !isFreestyleMatch(undefined, a)) return false;
      if (categoryFilter === 'poomsae' && (a.category_type === 'speed_kick' || isFreestyleMatch(undefined, a))) return false;

      return true;
    });
  }, [athletesList, searchQuery, levelFilter, categoryFilter]);

  // ==========================================
  // 2. HASIL PENILAIAN PERHITUNGAN
  // ==========================================
  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (selectedArenaFilter !== 'ALL' && m.arena_code !== selectedArenaFilter) return false;

      if (categoryFilter === 'speed_kick' && m.category_type !== 'speed_kick') return false;
      if (categoryFilter === 'freestyle' && !isFreestyleMatch(m, m.athlete)) return false;
      if (categoryFilter === 'poomsae' && (m.category_type === 'speed_kick' || isFreestyleMatch(m, m.athlete))) return false;

      const isCompleted = m.status === 'selesai' || m.final_score !== null;
      const isOngoing = m.is_current || m.status === 'aktif';

      if (statusFilter === 'completed' && !isCompleted) return false;
      if (statusFilter === 'ongoing' && !isOngoing) return false;
      if (statusFilter === 'pending' && (isCompleted || isOngoing)) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const num = String(m.match_number || '');
        const ath = m.athlete || athletesList.find((a) => a.id === m.athlete_id);
        const n1 = (ath?.name || '').toLowerCase();
        const n2 = (ath?.athlete2_name || '').toLowerCase();
        const c = (ath?.contingent || '').toLowerCase();
        const cat = (m.category_name || '').toLowerCase();
        if (!num.includes(q) && !n1.includes(q) && !n2.includes(q) && !c.includes(q) && !cat.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [matches, athletesList, selectedArenaFilter, categoryFilter, statusFilter, searchQuery]);

  // Sort matches: active first, then finished, then pending
  const sortedMatches = useMemo(() => {
    return [...filteredMatches].sort((a, b) => {
      if (a.is_current && !b.is_current) return -1;
      if (!a.is_current && b.is_current) return 1;
      const aDone = a.status === 'selesai' || a.final_score !== null;
      const bDone = b.status === 'selesai' || b.final_score !== null;
      if (aDone && !bDone) return -1;
      if (!aDone && bDone) return 1;
      return (a.match_number || 0) - (b.match_number || 0);
    });
  }, [filteredMatches]);

  // Video Penilaian active match resolution
  const activeVideoMatch = useMemo(() => {
    if (selectedVideoMatchId) {
      return matches.find((m) => m.id === selectedVideoMatchId) || matches[0];
    }
    // Default to the first current match or first completed match
    return (
      matches.find((m) => m.is_current) ||
      matches.find((m) => m.status === 'selesai' || m.final_score !== null) ||
      matches[0]
    );
  }, [matches, selectedVideoMatchId]);

  const activeVideoAthlete = useMemo(() => {
    if (!activeVideoMatch) return undefined;
    return athletesList.find((a) => a.id === activeVideoMatch.athlete_id) || activeVideoMatch.athlete;
  }, [athletesList, activeVideoMatch]);

  const videoConfig = useMemo(() => {
    const isSpeed = activeVideoMatch?.category_type === 'speed_kick';
    const formsCnt = activeVideoMatch?.forms_count === 1 ? 1 : 2;
    return resolveJudgeVideoConfig(
      activeVideoMatch?.id,
      activeVideoAthlete,
      activeVideoFormTab,
      formsCnt,
      isSpeed ? 'speed_kick' : 'poomsae'
    );
  }, [activeVideoMatch, activeVideoAthlete, activeVideoFormTab]);

  const videoMatchBreakdown = useMemo(() => {
    if (!activeVideoMatch) return null;
    return getMatchJudgeScoreBreakdown(activeVideoMatch, settings);
  }, [activeVideoMatch, settings]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* ========================================================================= */}
      {/* TOP HEADER: OFFICIAL TECHNICAL DELEGATE OVERVIEW                           */}
      {/* ========================================================================= */}
      <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 lg:px-6 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Role */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-[#C8102E] flex items-center justify-center shadow-md">
              <Award className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-black tracking-tight text-white uppercase">
                  TECHNICAL DELEGATE (TD)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  OFFICIAL OVERSIGHT
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                {settings.name || 'Poomsae & Speed Kicking Championship'} · {tdName}
              </p>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="hidden xl:flex items-center gap-3 bg-slate-950/70 px-3 py-1 rounded-xl border border-slate-800 text-xs">
            <div className="flex items-center gap-1.5 text-slate-300">
              <Users className="w-3.5 h-3.5 text-blue-400" />
              <span>{stats.totalAthletes} Atlet</span>
            </div>
            <span className="text-slate-700">|</span>
            <div className="flex items-center gap-1.5 text-slate-300">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{stats.completedMatches} Selesai</span>
            </div>
            <span className="text-slate-700">|</span>
            <div className="flex items-center gap-1.5 text-slate-300">
              <Radio className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
              <span>{stats.activeMatches} Live</span>
            </div>
            <span className="text-slate-700">|</span>
            <div className="flex items-center gap-1.5 text-slate-300">
              <Tv className="w-3.5 h-3.5 text-amber-400" />
              <span>{activeArenas.length} Lapangan</span>
            </div>
          </div>

          {/* Controls: Refresh, Rekap Modal, Logout */}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleManualRefresh}
              disabled={isSyncing}
              className="h-8 px-2.5 text-xs font-bold border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200"
              title="Perbarui data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline ml-1.5">Refresh</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => setIsRecapModalOpen(true)}
              className="h-8 px-3 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] text-white shadow-sm"
              title="Buka Lembar Rekap Lengkap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
              <span>Rekap Turnamen</span>
            </Button>

            <button
              type="button"
              onClick={handleLogout}
              className="h-8 px-2.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-red-950 hover:border-red-800 text-slate-300 hover:text-red-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Keluar"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Keluar</span>
            </button>
          </div>
        </div>

        {/* 4 PRIMARY TD TABS (STATISTIK, HASIL PENILAIAN, TAMPILAN MEDIA, VIDEO PENILAIAN) */}
        <div className="max-w-7xl mx-auto mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between overflow-x-auto gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('statistik')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'statistik'
                  ? 'bg-amber-500 text-slate-950 shadow-md font-black'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>1. Data Statistik Peserta</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('hasil')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'hasil'
                  ? 'bg-[#C8102E] text-white shadow-md font-black'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>2. Hasil Penilaian Juri</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('media')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'media'
                  ? 'bg-blue-600 text-white shadow-md font-black'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Tv className="w-4 h-4 shrink-0" />
              <span>3. Tampilan Media Arena</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'video'
                  ? 'bg-purple-600 text-white shadow-md font-black'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Video className="w-4 h-4 shrink-0" />
              <span>4. Video Penilaian &amp; Audit</span>
            </button>
          </div>

          <span className="text-[10px] font-bold text-slate-400 shrink-0 hidden sm:inline">
            Status Sistem: <span className="text-emerald-400">Sinkron Cloud</span>
          </span>
        </div>
      </header>

      {/* ========================================================================= */}
      {/* MAIN CONTENT AREA BY ACTIVE TAB                                           */}
      {/* ========================================================================= */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 lg:p-6 flex flex-col gap-5">
        {/* ===================================================================== */}
        {/* MENU 1: DATA STATISTIK PESERTA                                        */}
        {/* ===================================================================== */}
        {activeTab === 'statistik' && (
          <div className="space-y-5 animate-in fade-in duration-200">
            {/* Top Metric Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400">Total Atlet</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-black text-white">{stats.totalAthletes}</span>
                  <span className="text-[11px] text-emerald-400 font-bold">{stats.verifiedAthletes} Terverifikasi</span>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400">Prestasi (2 Video)</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-black text-amber-400">{stats.prestasiAthletes}</span>
                  <span className="text-[10px] text-slate-400">Poomsae WT</span>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400">Pemula / Festival</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-black text-emerald-400">{stats.pemulaAthletes}</span>
                  <span className="text-[10px] text-slate-400">Pool Grup 3</span>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400">Speed Kicking</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-black text-rose-400">{stats.speedKickAthletes}</span>
                  <span className="text-[10px] text-slate-400">60 Detik</span>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400">Freestyle WT</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-black text-fuchsia-400">{stats.freestyleAthletes}</span>
                  <span className="text-[10px] text-slate-400">6.0 + 4.0</span>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400">Kontingen / Dojang</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-black text-cyan-400">{stats.uniqueContingents}</span>
                  <span className="text-[10px] text-slate-400">Tim Terdaftar</span>
                </div>
              </div>
            </div>

            {/* Middle Section: Demographics & Top Contingents */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Gender & Format Breakdown */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <PieChart className="w-4 h-4 text-amber-400" />
                  <span>Komposisi Gender &amp; Format Lomba</span>
                </h3>

                <div className="space-y-3 my-4">
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-blue-400">Putra (Individu)</span>
                      <span>{stats.putraCount} atlet ({stats.totalAthletes > 0 ? Math.round((stats.putraCount / stats.totalAthletes) * 100) : 0}%)</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full"
                        style={{ width: `${stats.totalAthletes > 0 ? (stats.putraCount / stats.totalAthletes) * 100 : 0}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-rose-400">Putri (Individu)</span>
                      <span>{stats.putriCount} atlet ({stats.totalAthletes > 0 ? Math.round((stats.putriCount / stats.totalAthletes) * 100) : 0}%)</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-rose-500 rounded-full"
                        style={{ width: `${stats.totalAthletes > 0 ? (stats.putriCount / stats.totalAthletes) * 100 : 0}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-amber-400">Pair / Campuran</span>
                      <span>{stats.pairCount} tim ({stats.totalAthletes > 0 ? Math.round((stats.pairCount / stats.totalAthletes) * 100) : 0}%)</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{ width: `${stats.totalAthletes > 0 ? (stats.pairCount / stats.totalAthletes) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400 flex justify-between">
                  <span>Recognized: <strong className="text-white">{stats.recognizedAthletes}</strong></span>
                  <span>Freestyle: <strong className="text-fuchsia-300">{stats.freestyleAthletes}</strong></span>
                  <span>Speed Kick: <strong className="text-rose-300">{stats.speedKickAthletes}</strong></span>
                </div>
              </div>

              {/* Top Contingents */}
              <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    <span>Kontingen Terbanyak (Top 8 Dojang)</span>
                  </h3>
                  <span className="text-[11px] text-slate-400">Total {stats.uniqueContingents} Klub</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {stats.topContingents.map(([name, count], idx) => (
                    <div
                      key={name}
                      className="bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-slate-800 text-[10px] font-black flex items-center justify-center text-slate-300 shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-bold text-slate-200 truncate">{name}</span>
                      </div>
                      <Badge variant="outline" className="text-xs font-black border-slate-700 text-amber-400 shrink-0">
                        {count} Atlet
                      </Badge>
                    </div>
                  ))}
                </div>

                <div className="mt-3 pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                  Data peserta diperbarui otomatis sesuai registrasi dan verifikasi berkas resmi turnamen.
                </div>
              </div>
            </div>

            {/* Interactive Athlete Directory Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-blue-400" />
                    <span>Direktori Peserta Turnamen ({filteredAthletes.length} Atlet)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">Pencarian dan peninjauan berkas serta tautan video peserta</p>
                </div>

                {/* Filter Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
                    <Input
                      type="text"
                      placeholder="Cari nama, kontingen..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="h-8 pl-8 pr-3 text-xs w-48 sm:w-60 bg-slate-950 border-slate-700 text-slate-200 placeholder:text-slate-500 rounded-lg"
                    />
                  </div>

                  <select
                    className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200"
                    value={levelFilter}
                    onChange={(e) => setLevelFilter(e.target.value as 'ALL' | 'prestasi' | 'pemula')}
                  >
                    <option value="ALL">Semua Level</option>
                    <option value="prestasi">Prestasi (WT)</option>
                    <option value="pemula">Pemula / Festival</option>
                  </select>

                  <select
                    className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | 'poomsae' | 'freestyle' | 'speed_kick')}
                  >
                    <option value="ALL">Semua Kategori</option>
                    <option value="poomsae">Recognized Poomsae</option>
                    <option value="freestyle">Freestyle WT</option>
                    <option value="speed_kick">Speed Kicking</option>
                  </select>
                </div>
              </div>

              {/* Table Body */}
              <div className="overflow-x-auto max-h-[500px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-950/80 sticky top-0 z-10 text-slate-400 font-bold border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 w-12 text-center">No</th>
                      <th className="py-2.5 px-3">Nama Atlet</th>
                      <th className="py-2.5 px-3">Kontingen / Provinsi</th>
                      <th className="py-2.5 px-3">Kategori &amp; Kelas</th>
                      <th className="py-2.5 px-3">Tingkat</th>
                      <th className="py-2.5 px-3">Status Video</th>
                      <th className="py-2.5 px-3 text-center">Verifikasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium">
                    {filteredAthletes.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Tidak ada peserta yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredAthletes.map((a, idx) => {
                        const isFreestyle = isFreestyleMatch(undefined, a);
                        const isSpeed = a.category_type === 'speed_kick';
                        const hasV1 = Boolean(a.youtube_url);
                        const hasV2 = Boolean(a.youtube_url_2);

                        return (
                          <tr key={a.id} className="hover:bg-slate-800/40 transition-colors">
                            <td className="py-2.5 px-3 text-center font-bold text-slate-500">{idx + 1}</td>
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-slate-100">{a.name}</span>
                              {a.athlete2_name && (
                                <div className="text-[11px] text-amber-300 font-medium">&amp; {a.athlete2_name}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="text-slate-300">{a.contingent || '-'}</span>
                              {a.province && <div className="text-[10px] text-slate-500">{a.province}</div>}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="text-slate-200">{a.category_name || '-'}</span>
                              <div className="text-[10px] text-slate-400">{a.age_group || ''} · {a.gender || ''}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide inline-block ${
                                  isSpeed
                                    ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                    : isFreestyle
                                      ? 'bg-fuchsia-950 text-fuchsia-300 border border-fuchsia-800'
                                      : a.level === 'prestasi'
                                        ? 'bg-amber-950 text-amber-300 border border-amber-800'
                                        : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                }`}
                              >
                                {isSpeed ? 'Speed Kick' : isFreestyle ? 'Freestyle' : a.level || 'Pemula'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-1.5 text-[11px]">
                                {hasV1 ? (
                                  <a
                                    href={a.youtube_url || '#'}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-red-400 hover:text-red-300 inline-flex items-center gap-1 font-bold underline"
                                  >
                                    <Video className="w-3 h-3" />
                                    <span>V1</span>
                                  </a>
                                ) : (
                                  <span className="text-slate-600 font-medium">V1 (-)</span>
                                )}
                                {hasV2 && (
                                  <a
                                    href={a.youtube_url_2 || '#'}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-red-400 hover:text-red-300 inline-flex items-center gap-1 font-bold underline ml-1"
                                  >
                                    <Video className="w-3 h-3" />
                                    <span>V2</span>
                                  </a>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {a.verification_status === 'terverifikasi' ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-800/80 px-2 py-0.5 rounded-full">
                                  <CheckCircle2 className="w-3 h-3" /> Verified
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-950/60 border border-amber-800/80 px-2 py-0.5 rounded-full">
                                  <Clock className="w-3 h-3" /> Pending
                                </span>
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
          </div>
        )}

        {/* ===================================================================== */}
        {/* MENU 2: HASIL PENILAIAN JURI & AUDIT                                  */}
        {/* ===================================================================== */}
        {activeTab === 'hasil' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Filter Bar & Export Actions */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* Arena Filter */}
                <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setSelectedArenaFilter('ALL')}
                    className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                      selectedArenaFilter === 'ALL'
                        ? 'bg-[#C8102E] text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Semua Lapangan
                  </button>
                  {activeArenas.map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => setSelectedArenaFilter(ar)}
                      className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                        selectedArenaFilter === ar
                          ? 'bg-[#C8102E] text-white shadow-xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Lap {ar}
                    </button>
                  ))}
                </div>

                {/* Status Filter */}
                <select
                  className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'completed' | 'ongoing' | 'pending')}
                >
                  <option value="ALL">Semua Status</option>
                  <option value="completed">Selesai Dinilai</option>
                  <option value="ongoing">Sedang Berlangsung (Live)</option>
                  <option value="pending">Menunggu Giliran</option>
                </select>

                {/* Category Filter */}
                <select
                  className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | 'poomsae' | 'freestyle' | 'speed_kick')}
                >
                  <option value="ALL">Semua Kategori</option>
                  <option value="poomsae">Recognized Poomsae</option>
                  <option value="freestyle">Freestyle WT</option>
                  <option value="speed_kick">Speed Kicking</option>
                </select>
              </div>

              {/* Export Buttons */}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => exportMatchesToCSV(sortedMatches, settings.name, 'Rekap_Penilaian_TD', settings)}
                  className="h-8 text-xs font-bold border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 mr-1 text-emerald-400" />
                  <span>Ekspor CSV</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => printRecapSheet(sortedMatches, settings)}
                  className="h-8 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] text-white"
                >
                  <Printer className="w-3.5 h-3.5 mr-1" />
                  <span>Cetak Lembar Rekap</span>
                </Button>
              </div>
            </div>

            {/* Rekap Matches Table with Per-Judge Scores */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="p-3.5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300">
                  Menampilkan {sortedMatches.length} Partai · Skor dan Breakdown Transparansi Wasit
                </span>
                <span className="text-[11px] text-amber-400 font-semibold">
                  Klik &quot;Inspeksi Video&quot; untuk meninjau rekaman performa dan input juri
                </span>
              </div>

              <div className="overflow-x-auto max-h-[600px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-950 sticky top-0 z-10 text-slate-400 font-bold border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 w-14 text-center">Partai</th>
                      <th className="py-2.5 px-2 w-12 text-center">Lap</th>
                      <th className="py-2.5 px-3">Nama Atlet &amp; Kontingen</th>
                      <th className="py-2.5 px-3">Kategori / Babak</th>
                      <th className="py-2.5 px-2 text-center">Status</th>
                      <th className="py-2.5 px-2 text-center">J1</th>
                      <th className="py-2.5 px-2 text-center">J2</th>
                      <th className="py-2.5 px-2 text-center">J3</th>
                      <th className="py-2.5 px-2 text-center">J4</th>
                      <th className="py-2.5 px-2 text-center">J5</th>
                      <th className="py-2.5 px-3 text-right">Nilai Akhir</th>
                      <th className="py-2.5 px-3 text-center">Aksi TD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-medium">
                    {sortedMatches.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-8 text-center text-slate-500">
                          Tidak ada partai yang sesuai dengan filter yang dipilih.
                        </td>
                      </tr>
                    ) : (
                      sortedMatches.map((m) => {
                        const ath = m.athlete || athletesList.find((a) => a.id === m.athlete_id);
                        const breakdown = getMatchJudgeScoreBreakdown(m, settings);
                        const isCompleted = m.status === 'selesai' || m.final_score !== null;
                        const isCurrent = Boolean(m.is_current);

                        // Find score deviation among submitted judges
                        const validScores = breakdown.perJudge
                          .map((j) => j.combinedScore)
                          .filter((val): val is number => typeof val === 'number');
                        const scoreDeviation =
                          validScores.length >= 2
                            ? Math.max(...validScores) - Math.min(...validScores)
                            : 0;
                        const isHighDeviation = scoreDeviation >= 0.40;
                        const isApproved = Boolean(tdApprovedMatches[m.id]);

                        return (
                          <tr
                            key={m.id}
                            className={`hover:bg-slate-800/50 transition-colors ${
                              isCurrent ? 'bg-amber-950/20 ring-1 ring-inset ring-amber-500/30' : ''
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center font-black text-amber-400">
                              #{m.match_number}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              <span className="font-bold text-slate-300">Lap {m.arena_code}</span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-white">{ath?.name || 'Atlet Belum Ditentukan'}</div>
                              {ath?.athlete2_name && (
                                <div className="text-[11px] text-amber-300 font-medium">&amp; {ath.athlete2_name}</div>
                              )}
                              <div className="text-[10px] text-slate-400">{ath?.contingent || '-'}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="text-slate-200">{m.category_name}</div>
                              <div className="text-[10px] text-slate-400 uppercase font-semibold">
                                {m.round || 'Final'} · {m.level || 'Prestasi'}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              {isCurrent ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-400 bg-rose-950/80 px-2 py-0.5 rounded-full animate-pulse border border-rose-800">
                                  <Radio className="w-2.5 h-2.5" /> LIVE
                                </span>
                              ) : isCompleted ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-800">
                                  Selesai
                                </span>
                              ) : (
                                <span className="text-[10px] font-medium text-slate-500">Antre</span>
                              )}
                            </td>

                            {/* J1..J5 Judge Scores */}
                            {['J1', 'J2', 'J3', 'J4', 'J5'].map((pos) => {
                              const judgeItem = breakdown.perJudge.find((j) => j.position === pos);
                              const val = judgeItem?.combinedScore;
                              return (
                                <td key={pos} className="py-2.5 px-2 text-center font-mono">
                                  {val !== null && val !== undefined ? (
                                    <span className="font-bold text-slate-200">{val.toFixed(2)}</span>
                                  ) : (
                                    <span className="text-slate-600">-</span>
                                  )}
                                </td>
                              );
                            })}

                            {/* Final Score */}
                            <td className="py-2.5 px-3 text-right">
                              {m.final_score !== null && m.final_score !== undefined ? (
                                <div>
                                  <span className="text-sm font-black font-mono text-emerald-400">
                                    {m.final_score.toFixed(2)}
                                  </span>
                                  {isHighDeviation && (
                                    <div
                                      className="text-[9px] font-bold text-amber-400 flex items-center justify-end gap-0.5"
                                      title={`Selisih skor antar juri: ${scoreDeviation.toFixed(2)}`}
                                    >
                                      <AlertTriangle className="w-2.5 h-2.5" /> Dev {scoreDeviation.toFixed(2)}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-600 font-mono">-</span>
                              )}
                            </td>

                            {/* TD Action */}
                            <td className="py-2.5 px-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setSelectedVideoMatchId(m.id);
                                    setActiveTab('video');
                                  }}
                                  className="h-7 px-2 text-[11px] font-bold text-purple-300 hover:text-white hover:bg-purple-950/60 border border-purple-800/60 rounded-md"
                                  title="Inspeksi Video & Verifikasi Penilaian Wasit"
                                >
                                  <Video className="w-3.5 h-3.5 mr-1" />
                                  <span>Inspeksi</span>
                                </Button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleTdApproval(m.id)}
                                  className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                                    isApproved
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
                                  }`}
                                  title={isApproved ? 'Telah disetujui Technical Delegate' : 'Tandai Disetujui TD'}
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* MENU 3: TAMPILAN MEDIA SCOREBOARD ARENA                               */}
        {/* ===================================================================== */}
        {activeTab === 'media' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Arena Header & View Mode Switcher */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Tv className="w-4 h-4 text-blue-400" />
                  <span>Pemantau Layar LED Media Arena (Scoreboard Mirror)</span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  Pantau tampilan scoreboard langsung seperti yang dilihat penonton dan dewan juri di masing-masing lapangan
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Arena Switcher */}
                <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-700">
                  {activeArenas.map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => {
                        setSelectedMediaArena(ar);
                        setMediaViewMode('single');
                      }}
                      className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                        selectedMediaArena === ar && mediaViewMode === 'single'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Lapangan {ar}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setMediaViewMode('grid')}
                    className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                      mediaViewMode === 'grid'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Semua Lapangan (Grid)
                  </button>
                </div>

                {/* Popout Link */}
                <a
                  href={`/media?arena=${selectedMediaArena}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka Layar Penuh</span>
                </a>
              </div>
            </div>

            {/* SINGLE ARENA VIEW */}
            {mediaViewMode === 'single' && (
              <div className="space-y-4">
                {(() => {
                  const arenaMatch =
                    matches.find((m) => m.arena_code === selectedMediaArena && m.is_current) ||
                    matches.find((m) => m.arena_code === selectedMediaArena);
                  const arenaAth = arenaMatch
                    ? athletesList.find((a) => a.id === arenaMatch.athlete_id) || arenaMatch.athlete
                    : undefined;
                  const activeFormNum = arenaMatch?.active_form === 2 ? 2 : 1;
                  const arenaVideoCfg = resolveJudgeVideoConfig(
                    arenaMatch?.id,
                    arenaAth,
                    activeFormNum,
                    arenaMatch?.forms_count === 1 ? 1 : 2,
                    arenaMatch?.category_type === 'speed_kick' ? 'speed_kick' : 'poomsae'
                  );

                  return (
                    <>
                      {/* Live Video Preview Box */}
                      <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl p-3 sm:p-4">
                        <div className="mb-2 flex items-center justify-between text-xs px-1 text-slate-300 font-bold">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-purple-500 animate-pulse" />
                            <span>
                              Video Performa Sedang Dinilai · Partai #{arenaMatch?.match_number || '-'} ({arenaAth?.name || 'Atlet'})
                            </span>
                          </div>
                          <span className="text-[11px] text-amber-400 uppercase font-black">
                            {arenaMatch?.category_type === 'speed_kick' ? 'Speed Kicking' : `Gerakan ${activeFormNum}`}
                          </span>
                        </div>
                        <div className="w-full aspect-video bg-black rounded-2xl overflow-hidden border border-slate-800 flex items-center justify-center">
                          {arenaVideoCfg.videoUrl ? (
                            <iframe
                              key={arenaVideoCfg.iframeKey}
                              className="w-full h-full border-0"
                              src={getYouTubeEmbedUrl(arenaVideoCfg.videoUrl, arenaVideoCfg.startSeconds) || ''}
                              title={`Video Live Arena ${selectedMediaArena}`}
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          ) : (
                            <div className="text-center p-6 text-slate-500">
                              <Video className="w-10 h-10 mx-auto mb-2 opacity-30 text-slate-400" />
                              <p className="text-xs font-bold text-slate-400">Belum ada video aktif atau URL YouTube untuk atlet ini</p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Scoreboard Mirror Box */}
                      <div className="bg-black border border-slate-800 rounded-3xl overflow-hidden shadow-2xl p-2 sm:p-4">
                        <div className="mb-2 flex items-center justify-between text-xs px-2 text-slate-400">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                            <span className="font-bold text-white">Live Mirror Scoreboard: Lapangan {selectedMediaArena}</span>
                          </div>
                          <span>Resolusi Adaptif LED 16:9</span>
                        </div>

                        <div className="w-full rounded-2xl overflow-hidden border border-neutral-800 bg-black min-h-[460px] flex flex-col justify-center">
                          <MiniMediaPreview
                            selectedArena={selectedMediaArena}
                            currentMatch={arenaMatch}
                            activeAthlete={arenaAth}
                            settings={settings}
                            judgesList={judgesList}
                          />
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* MULTI ARENA GRID VIEW */}
            {mediaViewMode === 'grid' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeArenas.map((ar) => {
                  const arenaMatch =
                    matches.find((m) => m.arena_code === ar && m.is_current) ||
                    matches.find((m) => m.arena_code === ar);
                  const arenaAth = arenaMatch
                    ? athletesList.find((a) => a.id === arenaMatch.athlete_id) || arenaMatch.athlete
                    : undefined;

                  return (
                    <div
                      key={ar}
                      className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col"
                    >
                      <div className="bg-slate-950 px-3 py-2 border-b border-slate-800 flex items-center justify-between">
                        <span className="font-black text-xs text-white">LAPANGAN {ar}</span>
                        {arenaMatch?.is_current ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-black bg-rose-950 text-rose-300 border border-rose-800 animate-pulse">
                            LIVE #{arenaMatch.match_number}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">Standby</span>
                        )}
                      </div>

                      <div className="bg-black p-2 flex-1 flex flex-col justify-center min-h-[260px]">
                        <MiniMediaPreview
                          selectedArena={ar}
                          currentMatch={arenaMatch}
                          activeAthlete={arenaAth}
                          settings={settings}
                          judgesList={judgesList}
                          compact
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* MENU 4: VIDEO PENILAIAN & AUDIT OVERSIGHT                             */}
        {/* ===================================================================== */}
        {activeTab === 'video' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Top Selector: Choose Match for Video Review */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Video className="w-4 h-4 text-purple-400" />
                  <span>Inspeksi Video Penampilan Atlet &amp; Audit Skor Wasit</span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  Putar rekaman video performa atlet sambil memeriksa rincian input skor, deduksi, dan gamjeom dari masing-masing juri
                </p>
              </div>

              {/* Match Select Dropdown */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-400">Pilih Partai:</span>
                <select
                  className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-slate-100 max-w-xs truncate"
                  value={activeVideoMatch?.id || ''}
                  onChange={(e) => setSelectedVideoMatchId(e.target.value)}
                >
                  {sortedMatches.map((m) => {
                    const ath = m.athlete || athletesList.find((a) => a.id === m.athlete_id);
                    return (
                      <option key={m.id} value={m.id}>
                        Partai #{m.match_number} ({ath?.name || 'Atlet'}) - Lap {m.arena_code}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* Main Video & Score Audit Dual Panel */}
            {activeVideoMatch ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* LEFT COLUMN: RESPONSIVE VIDEO PLAYER & CUES */}
                <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
                  {/* Athlete & Video Header */}
                  <div className="p-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-sm text-amber-400">
                          PARTAI #{activeVideoMatch.match_number} (Lap {activeVideoMatch.arena_code})
                        </span>
                        <span className="text-xs font-bold text-slate-300">· {activeVideoAthlete?.name}</span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {activeVideoAthlete?.contingent} · {activeVideoMatch.category_name}
                      </p>
                    </div>

                    {/* Prestasi Gerakan 1 / 2 Video Switcher */}
                    {isPrestasiTwoVideoTarget(activeVideoMatch, activeVideoAthlete) && (
                      <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-700">
                        <button
                          type="button"
                          onClick={() => setActiveVideoFormTab(1)}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                            activeVideoFormTab === 1
                              ? 'bg-purple-600 text-white shadow-xs'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Gerakan 1
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveVideoFormTab(2)}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                            activeVideoFormTab === 2
                              ? 'bg-purple-600 text-white shadow-xs'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Gerakan 2
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Video Embed Container */}
                  <div className="relative w-full aspect-video bg-black flex items-center justify-center">
                    {videoConfig.videoUrl ? (
                      <iframe
                        key={videoConfig.iframeKey}
                        className="absolute inset-0 w-full h-full border-0"
                        src={getYouTubeEmbedUrl(videoConfig.videoUrl, videoConfig.startSeconds) || ''}
                        title={`Video Partai #${activeVideoMatch.match_number}`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <div className="text-center p-6 text-slate-500">
                        <Video className="w-12 h-12 mx-auto mb-2 opacity-40 text-slate-400" />
                        <p className="text-sm font-bold text-slate-300">Tautan video belum tersedia untuk atlet ini</p>
                        <p className="text-xs text-slate-500 mt-1">
                          Harap periksa kolom Video YouTube pada database atlet peserta turnamen.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Video Timestamp Information & YouTube Link */}
                  <div className="p-3 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between text-xs text-slate-400 gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-300">
                        Target Penilaian: {activeVideoMatch.category_type === 'speed_kick' ? 'Speed Kicking' : `Gerakan ${activeVideoFormTab}`}
                      </span>
                      {activeVideoAthlete?.form2_start_seconds && activeVideoFormTab === 2 && (
                        <span className="text-[11px] text-amber-400 bg-amber-950/70 border border-amber-800/80 px-2 py-0.5 rounded">
                          Seek Detik: {activeVideoAthlete.form2_start_seconds}s
                        </span>
                      )}
                    </div>

                    {videoConfig.videoUrl && (
                      <a
                        href={videoConfig.videoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-red-400 hover:text-red-300 font-bold inline-flex items-center gap-1 underline text-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Buka di YouTube</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN: PER-JUDGE BREAKDOWN & TD AUDIT NOTES */}
                <div className="lg:col-span-5 flex flex-col gap-4">
                  {/* Per-Judge Score Breakdown Card */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-3 border-b border-slate-800 pb-2.5">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-amber-400" />
                        <span>Detail Nilai Dewan Juri</span>
                      </h4>
                      <div className="text-right">
                        <span className="text-xs font-bold text-slate-400">Nilai Akhir: </span>
                        <span className="text-base font-black font-mono text-emerald-400">
                          {activeVideoMatch.final_score !== null ? activeVideoMatch.final_score.toFixed(2) : '-'}
                        </span>
                      </div>
                    </div>

                    {/* Judge Breakdown List */}
                    <div className="space-y-2.5">
                      {videoMatchBreakdown?.perJudge.map((j) => {
                        const activeFormDetail =
                          activeVideoFormTab === 2
                            ? activeVideoMatch.scores?.form2_scores?.[j.position]
                            : activeVideoMatch.scores?.form1_scores?.[j.position];
                        const speedDetail = activeVideoMatch.scores?.speed_kick_scores?.[j.position];
                        const isSpeed = activeVideoMatch.category_type === 'speed_kick';

                        return (
                          <div
                            key={j.position}
                            className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3 flex flex-col gap-1.5"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                                  {j.position}
                                </span>
                                <span className="text-xs font-bold text-slate-200">
                                  {j.judgeName || `Wasit ${j.position}`}
                                </span>
                              </div>
                              <span className="text-sm font-black font-mono text-white">
                                {j.combinedScore !== null ? j.combinedScore.toFixed(2) : 'Menunggu'}
                              </span>
                            </div>

                            {/* Detailed breakdown subtext */}
                            {isSpeed && speedDetail ? (
                              <div className="grid grid-cols-4 gap-1 text-[10px] text-slate-400 bg-slate-900/60 p-2 rounded-lg mt-1">
                                <div>Pukulan: <strong className="text-slate-200">{speedDetail.punches || 0}</strong></div>
                                <div>Badan: <strong className="text-slate-200">{speedDetail.body_kicks || 0}</strong></div>
                                <div>Kepala: <strong className="text-slate-200">{speedDetail.head_kicks || 0}</strong></div>
                                <div>Putar: <strong className="text-slate-200">{speedDetail.spin_head_kicks || 0}</strong></div>
                              </div>
                            ) : activeFormDetail ? (
                              <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400 bg-slate-900/60 px-2.5 py-1.5 rounded-lg mt-1">
                                <div>Akurasi: <strong className="text-rose-300">{activeFormDetail.accuracy?.toFixed(2)}</strong></div>
                                <div>Presentasi: <strong className="text-blue-300">{activeFormDetail.presentation_total?.toFixed(2)}</strong></div>
                                {activeFormDetail.gamjeom_penalty > 0 && (
                                  <div>Gamjeom: <strong className="text-rose-400">-{activeFormDetail.gamjeom_penalty.toFixed(1)}</strong></div>
                                )}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Technical Delegate Notes & Verification Box */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        <span>Catatan &amp; Verifikasi Technical Delegate</span>
                      </h4>
                      <button
                        type="button"
                        onClick={() => handleToggleTdApproval(activeVideoMatch.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                          tdApprovedMatches[activeVideoMatch.id]
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {tdApprovedMatches[activeVideoMatch.id] ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Diverifikasi TD</span>
                          </>
                        ) : (
                          <span>Tandai Disetujui</span>
                        )}
                      </button>
                    </div>

                    <textarea
                      rows={3}
                      value={tdNotes[activeVideoMatch.id] || ''}
                      onChange={(e) => handleSaveTdNote(activeVideoMatch.id, e.target.value)}
                      placeholder="Tulis catatan evaluasi teknis, kepatuhan aturan WT, atau catatan juri untuk partai ini..."
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />

                    <p className="text-[10px] text-slate-500">
                      Catatan Technical Delegate tersimpan otomatis di perangkat untuk keperluan rekap dan laporan akhir kejuaraan.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-12 text-center text-slate-500 bg-slate-900 rounded-2xl border border-slate-800">
                <Video className="w-12 h-12 mx-auto mb-2 opacity-30 text-slate-400" />
                <p className="text-sm font-bold text-slate-300">Belum ada partai yang dipilih</p>
                <p className="text-xs text-slate-500 mt-1">Pilih nomor partai pada daftar di atas untuk memulai inspeksi video.</p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Recap Modal for TD */}
      <RecapModal
        isOpen={isRecapModalOpen}
        onClose={() => setIsRecapModalOpen(false)}
        matches={matches}
        settings={settings}
      />
    </div>
  );
}
