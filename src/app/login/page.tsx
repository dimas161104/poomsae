'use client';

import { useState, useEffect, useRef, Suspense, ChangeEvent, FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Lock, Shield, Star, Monitor, PlaySquare, Award,
  Mail, Eye, EyeOff, Trophy, LogIn, AlertCircle, X as XIcon
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { setRoleSession } from '@/lib/session';
import { useFirebaseAuth } from '@/components/shared/firebase-provider';
import { dbService } from '@/lib/db-service';
import { getActiveArenaCodes, type ArenaCode } from '@/lib/utils';

type LoginTab = 'admin' | 'operator' | 'juri' | 'td' | 'monitor';

function parseRoleTab(roleParam: string | null): LoginTab {
  if (roleParam === 'admin' || roleParam === 'operator' || roleParam === 'juri' || roleParam === 'td' || roleParam === 'monitor') {
    return roleParam;
  }
  if (roleParam === 'media') {
    return 'monitor';
  }
  return 'admin';
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user: firebaseUser,
    isAdminUser,
    staffRole,
    judgeSession,
    staffSession,
    authError,
    signInJudgeWithCodePin,
    signInStaffWithCredentials,
    signOutFirebase,
  } = useFirebaseAuth();

  const [activeTab, setActiveTab] = useState<LoginTab>(() => parseRoleTab(searchParams.get('role')));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Admin state (Username/Email + PIN — otomatis terhubung ke Firebase Cloud)
  const [adminIdentifier, setAdminIdentifier] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Active arenas from Tournament Settings
  const [arenaCount, setArenaCount] = useState<number>(() => dbService.getSettings().arena_count);
  const activeArenas = getActiveArenaCodes(arenaCount);

  // Operator state (Username + PIN — otomatis terhubung ke Firebase Cloud)
  const [operatorUsername, setOperatorUsername] = useState('');
  const [operatorPin, setOperatorPin] = useState('');
  const [operatorArena, setOperatorArena] = useState<ArenaCode>('A');

  // Juri state (kosong secara default & posisi otomatis mengikuti akun juri agar J1/J2 tidak salah masuk ke J3)
  const [juriCode, setJuriCode] = useState('');
  const [juriPins, setJuriPins] = useState(['', '', '', '', '', '']);
  const [juriArena, setJuriArena] = useState<ArenaCode>('A');
  const [juriPosition, setJuriPosition] = useState<string>('AUTO');
  const pinRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Monitor / Media state
  const [accessCode, setAccessCode] = useState('KEJNAS2025');
  const [monitorArena, setMonitorArena] = useState<ArenaCode>('A');

  // TD state
  const [tdCode, setTdCode] = useState('J-2025-006');
  const [tdPin, setTdPin] = useState('667788');

  useEffect(() => {
    const syncArenas = () => {
      const count = dbService.getSettings().arena_count;
      setArenaCount(count);
      const valid = getActiveArenaCodes(count);
      setOperatorArena((prev) => (valid.includes(prev) ? prev : valid[0]));
      setJuriArena((prev) => (valid.includes(prev) ? prev : valid[0]));
      setMonitorArena((prev) => (valid.includes(prev) ? prev : valid[0]));
    };
    syncArenas();
    return dbService.subscribe(syncArenas);
  }, []);

  // Admin login submit (Username/Email + PIN otomatis connect ke Firebase)
  const handleAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const authResult = await signInStaffWithCredentials(adminIdentifier, adminPassword, 'admin');
      if (!authResult.ok) {
        setLoading(false);
        setError(authResult.error || 'Username/Email atau PIN Admin tidak cocok.');
        return;
      }

      setRoleSession('admin', {
        email: authResult.identifier || adminIdentifier.trim(),
        loggedIn: true,
      });
      router.push('/admin');
    } catch {
      setLoading(false);
      setError('Gagal masuk ke portal Admin. Silakan coba lagi.');
    }
  };

  // Operator login submit (Username + PIN otomatis connect ke Firebase)
  const handleOperatorSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const authResult = await signInStaffWithCredentials(
        operatorUsername,
        operatorPin,
        'operator',
        operatorArena
      );
      if (!authResult.ok) {
        setLoading(false);
        setError(authResult.error || 'Username atau PIN Operator tidak cocok.');
        return;
      }

      setRoleSession('operator', {
        username: authResult.identifier || operatorUsername.trim(),
        arena: operatorArena,
      });
      router.push('/operator');
    } catch {
      setLoading(false);
      setError('Gagal masuk ke konsol Operator. Silakan coba lagi.');
    }
  };

  // Juri login submit (Kode Juri + PIN via Firebase Anonymous Auth, tanpa login Google)
  const handleJuriSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const pinStr = juriPins.join('');
      const authResult = await signInJudgeWithCodePin(juriCode, pinStr, juriArena, juriPosition);
      if (!authResult.ok) {
        setLoading(false);
        setError(authResult.error || 'Kode Juri atau PIN tidak valid.');
        return;
      }

      const resolvedPos = authResult.position || (juriPosition === 'AUTO' ? 'J1' : juriPosition);
      setRoleSession('juri', {
        judge_code: authResult.judgeCode || juriCode.trim().toUpperCase(),
        judge_name: authResult.judgeName,
        pin: pinStr,
        arena: authResult.arena || juriArena,
        position: resolvedPos,
      });

      if (resolvedPos === 'cadangan') {
        setRoleSession('td', {
          name: authResult.judgeName || 'Technical Delegate',
          judge_code: authResult.judgeCode || juriCode.trim().toUpperCase(),
          pin: pinStr,
          arena: 'ALL',
          loggedIn: true,
        });
        router.push('/td');
      } else {
        router.push('/juri');
      }
    } catch {
      setLoading(false);
      setError('Gagal masuk ke stasiun Juri. Silakan coba lagi.');
    }
  };

  // Technical Delegate login submit
  const handleTdSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const authResult = await signInJudgeWithCodePin(tdCode.trim(), tdPin.trim(), 'A', 'cadangan');
      setRoleSession('td', {
        name: authResult.judgeName || 'Agus Salim (Technical Delegate)',
        judge_code: tdCode.trim().toUpperCase(),
        pin: tdPin.trim(),
        arena: 'ALL',
        loggedIn: true,
      });
      router.push('/td');
    } catch {
      setRoleSession('td', {
        name: 'Technical Delegate',
        judge_code: tdCode.trim().toUpperCase(),
        pin: tdPin.trim(),
        arena: 'ALL',
        loggedIn: true,
      });
      router.push('/td');
    } finally {
      setLoading(false);
    }
  };

  // Monitor / Media login submit
  const handleMonitorSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      setRoleSession('media', { access_code: accessCode, arena: monitorArena });
      router.push('/media');
    } catch {
      setLoading(false);
      setError('Gagal membuka layar Media. Silakan coba lagi.');
    }
  };

  const handlePinChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;
    const newPins = [...juriPins];
    newPins[index] = value.slice(-1);
    setJuriPins(newPins);
    if (value && index < 5) {
      pinRefs.current[index + 1]?.focus();
    }
  };

  const handlePinKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !juriPins[index] && index > 0) {
      pinRefs.current[index - 1]?.focus();
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7FB] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col md:flex-row border border-gray-100">
        {/* Left Side: Brand Panel */}
        <div className="md:w-5/12 bg-gradient-to-br from-[#C8102E] to-[#9B0C23] p-6 lg:p-8 text-white flex flex-col justify-between gap-8 relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-40 h-40 bg-white/10 rounded-full blur-2xl"></div>
          
          <div className="relative z-10 space-y-5">
            <Link href="/login" className="inline-flex items-center gap-2 group">
              <div className="w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                <Trophy className="w-4 h-4 text-[#C8102E]" />
              </div>
              <span className="text-lg font-black tracking-tight">
                POOMSAE <span className="text-yellow-400">ONLINE</span>
              </span>
            </Link>

            <div className="space-y-2">
              <Badge variant="outline" className="border-white/30 text-white bg-white/10 text-[11px] px-2.5 py-0.5 font-bold">
                ✓ V2.4 OFFICIAL PSS • REAL-TIME SYNC
              </Badge>
              <h2 className="text-2xl lg:text-3xl font-black leading-tight pt-1">
                Online Poomsae Scoring System
              </h2>
            </div>
          </div>

          <p className="relative z-10 text-xs lg:text-sm font-semibold text-yellow-400">
            TFC Taekwondo Games Management System
          </p>
        </div>

        {/* Right Side: Form Panel */}
        <div className="md:w-7/12 p-6 lg:p-7 flex flex-col justify-center">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h1 className="text-xl font-black text-gray-900">User Login</h1>
            </div>

            {/* Firebase Cloud Sync Panel */}
            {activeTab === 'juri' ? (
              <div className="mb-5 p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wide">
                    {judgeSession
                      ? `Sesi Juri Aktif · ${judgeSession.judge_name} (${judgeSession.judge_code})`
                      : 'Login Juri Tanpa Akun Google'}
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    Cukup masukkan Kode Juri &amp; PIN 6 digit. Nilai otomatis tersimpan real-time ke database.
                  </p>
                </div>
              </div>
            ) : (firebaseUser && firebaseUser.emailVerified) || staffSession ? (
              <div className="mb-5 p-3.5 rounded-2xl border border-gray-200 bg-gray-50 flex flex-wrap items-center justify-between gap-3">
                {firebaseUser && firebaseUser.emailVerified ? (
                  <>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">
                        Firebase Cloud Sync Aktif ({isAdminUser ? 'Google Admin' : staffRole})
                      </p>
                      <p className="text-xs font-semibold text-gray-800 truncate">{firebaseUser.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {isAdminUser && activeTab === 'admin' && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setRoleSession('admin', { email: firebaseUser.email || 'admin', loggedIn: true });
                            router.push('/admin');
                          }}
                          className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Buka Portal Admin
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => void signOutFirebase()}
                        className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-[11px] font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
                      >
                        Ganti Akun
                      </button>
                    </div>
                  </>
                ) : staffSession ? (
                  <>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">
                        Firebase Cloud Sync Aktif ({staffSession.role === 'admin' ? 'Admin PIN' : 'Operator PIN'})
                      </p>
                      <p className="text-xs font-semibold text-gray-800 truncate">
                        {staffSession.name} ({staffSession.identifier})
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          if (staffSession.role === 'admin') {
                            setRoleSession('admin', { email: staffSession.identifier, loggedIn: true });
                            router.push('/admin');
                          } else {
                            setRoleSession('operator', {
                              username: staffSession.identifier,
                              arena: staffSession.assigned_arena || operatorArena,
                            });
                            router.push('/operator');
                          }
                        }}
                        className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        Lanjutkan Sesi
                      </Button>
                      <button
                        type="button"
                        onClick={() => void signOutFirebase()}
                        className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-[11px] font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
                      >
                        Keluar
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            {authError && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl font-semibold">
                {authError}
              </div>
            )}

            {/* 5 Role Tabs: Admin, Operator, Juri, TD, Media */}
            <div className="grid grid-cols-5 gap-1 mb-5 bg-gray-100 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => { setActiveTab('admin'); setError(null); }}
                className={`py-2 px-1 rounded-xl text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'admin' ? 'bg-[#C8102E] text-white shadow-md' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>Admin</span>
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('operator'); setError(null); }}
                className={`py-2 px-1 rounded-xl text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'operator' ? 'bg-[#C8102E] text-white shadow-md' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <PlaySquare className="w-3.5 h-3.5 shrink-0" />
                <span>Operator</span>
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('juri'); setError(null); }}
                className={`py-2 px-1 rounded-xl text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'juri' ? 'bg-[#C8102E] text-white shadow-md' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Star className="w-3.5 h-3.5 shrink-0" />
                <span>Juri</span>
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('td'); setError(null); }}
                className={`py-2 px-1 rounded-xl text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'td' ? 'bg-[#C8102E] text-white shadow-md' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Award className="w-3.5 h-3.5 shrink-0" />
                <span>TD</span>
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('monitor'); setError(null); }}
                className={`py-2 px-1 rounded-xl text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'monitor' ? 'bg-[#C8102E] text-white shadow-md' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Monitor className="w-3.5 h-3.5 shrink-0" />
                <span>Media</span>
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 text-red-600" />
                  <span>{error}</span>
                </div>
                <button onClick={() => setError(null)}><XIcon className="w-4 h-4" /></button>
              </div>
            )}

            {/* TAB 1: ADMIN FORM */}
            {activeTab === 'admin' && (
              <form onSubmit={handleAdminSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Username atau Email Admin</label>
                  <Input
                    type="text"
                    required
                    icon={<Mail className="w-4 h-4" />}
                    value={adminIdentifier}
                    onChange={(e) => setAdminIdentifier(e.target.value)}
                    placeholder="admin atau admin@pbti-poomsae.id"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">PIN / Kata Sandi Admin</label>
                  <div className="relative">
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      required
                      icon={<Lock className="w-4 h-4" />}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Masukkan PIN / kata sandi Admin"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" loading={loading} className="w-full h-11 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] shadow-md cursor-pointer">
                  <LogIn className="w-4 h-4 mr-1" /> Masuk sebagai Admin Kejuaraan
                </Button>
              </form>
            )}

            {/* TAB 2: OPERATOR FORM */}
            {activeTab === 'operator' && (
              <form onSubmit={handleOperatorSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Username atau Email Operator</label>
                  <Input
                    type="text"
                    required
                    icon={<PlaySquare className="w-4 h-4" />}
                    value={operatorUsername}
                    onChange={(e) => setOperatorUsername(e.target.value)}
                    placeholder="operator_a"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">PIN Akses Operator</label>
                  <Input
                    type="password"
                    required
                    icon={<Lock className="w-4 h-4" />}
                    value={operatorPin}
                    onChange={(e) => setOperatorPin(e.target.value)}
                    placeholder="Masukkan PIN Operator"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Pilih Lapangan Operasi</label>
                  <select
                    className="w-full h-11 rounded-lg border border-gray-200 px-3 bg-white text-xs font-semibold focus:ring-2 focus:ring-[#C8102E]"
                    value={operatorArena}
                    onChange={(e) => setOperatorArena(e.target.value as ArenaCode)}
                  >
                    {activeArenas.map((ar) => (
                      <option key={ar} value={ar}>
                        Lapangan {ar}
                      </option>
                    ))}
                  </select>
                </div>

                <Button type="submit" loading={loading} className="w-full h-11 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] shadow-md cursor-pointer">
                  <LogIn className="w-4 h-4 mr-1" /> Masuk ke Konsol Operator
                </Button>
              </form>
            )}

            {/* TAB 3: JURI LAPANGAN FORM */}
            {activeTab === 'juri' && (
              <form onSubmit={handleJuriSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Kode Juri</label>
                    <Input
                      required
                      icon={<Star className="w-4 h-4" />}
                      value={juriCode}
                      onChange={(e) => setJuriCode(e.target.value)}
                      placeholder="J-2025-003"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Posisi Meja Juri</label>
                    <select
                      className="w-full h-10 rounded-lg border border-gray-200 px-3 bg-white text-xs font-semibold focus:ring-2 focus:ring-[#C8102E]"
                      value={juriPosition}
                      onChange={(e) => setJuriPosition(e.target.value)}
                    >
                      <option value="AUTO">Otomatis (Sesuai Akun Juri)</option>
                      <option value="J1">Juri 1 (J1)</option>
                      <option value="J2">Juri 2 (J2)</option>
                      <option value="J3">Juri 3 (J3)</option>
                      <option value="J4">Juri 4 (J4)</option>
                      <option value="J5">Juri 5 (J5)</option>
                      <option value="cadangan">Technical Delegate</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">PIN 6 Digit Juri</label>
                  <div className="grid grid-cols-6 gap-2">
                    {juriPins.map((val, idx) => (
                      <input
                        key={idx}
                        ref={(el) => { pinRefs.current[idx] = el; }}
                        type="password"
                        maxLength={1}
                        value={val}
                        onChange={(e: ChangeEvent<HTMLInputElement>) => handlePinChange(idx, e.target.value)}
                        onKeyDown={(e) => handlePinKeyDown(idx, e)}
                        className="w-full h-10 text-center text-base font-black border-2 border-gray-200 rounded-xl focus:border-[#C8102E] focus:outline-none bg-gray-50 focus:bg-white"
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Pilih Arena Lapangan Penugasan</label>
                  <select
                    className="w-full h-10 rounded-lg border border-gray-200 px-3 bg-white text-xs font-semibold focus:ring-2 focus:ring-[#C8102E]"
                    value={juriArena}
                    onChange={(e) => setJuriArena(e.target.value as ArenaCode)}
                  >
                    {activeArenas.map((ar, idx) => (
                      <option key={ar} value={ar}>
                        Arena {idx + 1} (Lapangan {ar})
                      </option>
                    ))}
                  </select>
                </div>

                <Button type="submit" loading={loading} className="w-full h-11 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] shadow-md cursor-pointer">
                  <LogIn className="w-4 h-4 mr-1" /> Masuk sebagai Juri Lapangan
                </Button>
              </form>
            )}

            {/* TAB 4: TECHNICAL DELEGATE (TD) FORM */}
            {activeTab === 'td' && (
              <form onSubmit={handleTdSubmit} className="space-y-4">
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs">
                  <p className="font-bold flex items-center gap-1.5 mb-1">
                    <Award className="w-4 h-4 text-amber-700" />
                    <span>Portal Pengawasan Resmi Technical Delegate</span>
                  </p>
                  <p className="text-[11px] text-amber-800">
                    Akses statistik peserta, hasil dan rekap penilaian juri, pemantau live media arena, dan inspeksi video performa atlet.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Kode Akun TD / Wasit</label>
                  <Input
                    required
                    icon={<Award className="w-4 h-4" />}
                    value={tdCode}
                    onChange={(e) => setTdCode(e.target.value)}
                    placeholder="J-2025-006 (Agus Salim)"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">PIN 6 Digit TD</label>
                  <Input
                    required
                    type="password"
                    maxLength={6}
                    icon={<Lock className="w-4 h-4" />}
                    value={tdPin}
                    onChange={(e) => setTdPin(e.target.value)}
                    placeholder="667788"
                  />
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    loading={loading}
                    className="w-full h-11 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] shadow-md cursor-pointer"
                  >
                    <Award className="w-4 h-4 mr-1.5" /> Masuk ke Portal Technical Delegate
                  </Button>
                </div>
              </form>
            )}

            {/* TAB 5: MEDIA / PROYEKTOR / MONITOR FORM */}
            {activeTab === 'monitor' && (
              <form onSubmit={handleMonitorSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Kode Akses Layar Media / Event</label>
                  <Input
                    required
                    icon={<Monitor className="w-4 h-4" />}
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value)}
                    placeholder="KEJNAS2025"
                  />
                  <p className="text-[11px] text-gray-500 mt-1">Mode layar besar untuk proyektor arena atau monitor publik.</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Pilih Arena Tampilan Proyektor</label>
                  <select
                    className="w-full h-11 rounded-lg border border-gray-200 px-3 bg-white text-xs font-semibold focus:ring-2 focus:ring-[#C8102E]"
                    value={monitorArena}
                    onChange={(e) => setMonitorArena(e.target.value as ArenaCode)}
                  >
                    {activeArenas.map((ar) => (
                      <option key={ar} value={ar}>
                        Layar Proyektor Lapangan {ar}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pt-2">
                  <Button 
                    type="submit" 
                    loading={loading} 
                    className="w-full h-11 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] shadow-md cursor-pointer"
                  >
                    <Monitor className="w-4 h-4 mr-1.5" /> Buka Layar Proyektor
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F7F7FB] flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-4 border-gray-200 border-t-[#C8102E] animate-spin" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
