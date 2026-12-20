'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import {
  Trophy,
  LayoutDashboard,
  Monitor,
  Gamepad2,
  GitBranch,
  Database,
  Shield,
  Settings,
  BarChart3,
  RotateCcw,
  LogOut,
  ChevronLeft,
  ChevronRight,
  PlaySquare,
  ArrowLeft,
  Menu,
  X,
  UserPlus,
  Users,
  Zap,
  Radio,
} from 'lucide-react';
import { clearAllSessions } from '@/lib/session';
import { useFirebaseAuth } from '@/components/shared/firebase-provider';

interface MenuItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  danger?: boolean;
}

const adminMenuItems: MenuItem[] = [
  { href: '/admin', label: 'Verifikasi Atlet', icon: Shield },
  { href: '/admin?tab=pendaftaran', label: 'Pendaftaran Atlet', icon: UserPlus },
  { href: '/admin?tab=wasit', label: 'Database Wasit & User', icon: Database },
  { href: '/admin?tab=bracket', label: 'Bagan Prestasi & Cut-Off', icon: GitBranch },
  { href: '/admin?tab=pemula', label: 'Bagan Pemula', icon: Users },
  { href: '/admin?tab=speedkick', label: 'Bagan Speed Kicking', icon: Zap },
  { href: '/admin?tab=rekap', label: 'Rekap & Ekspor', icon: BarChart3 },
  { href: '/admin?tab=monitor', label: 'Monitor & Inspeksi Juri', icon: Radio },
  { href: '/media', label: 'Layar Proyektor Media', icon: Monitor },
  { href: '/monitor', label: 'Klasemen Publik', icon: Trophy },
  { href: '/admin?tab=reset', label: 'Reset Turnamen', icon: RotateCcw, danger: true },
  { href: '/admin?tab=console', label: 'Match Console', icon: LayoutDashboard },
  { href: '/admin?tab=settings', label: 'Pengaturan Sistem', icon: Settings },
];

const juriMenuItems: MenuItem[] = [
  { href: '/juri', label: 'Stasiun Penjurian', icon: Gamepad2 },
];

const operatorMenuItems: MenuItem[] = [
  { href: '/operator', label: 'Konsol Operator', icon: PlaySquare },
  { href: '/admin?tab=console', label: 'Match Console', icon: LayoutDashboard },
];

function CollapsedTooltip({ label }: { label: string }) {
  return (
    <span
      role="tooltip"
      className="hidden md:flex items-center pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 z-[60] opacity-0 invisible translate-x-1 group-hover:opacity-100 group-hover:visible group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:visible group-focus-visible:translate-x-0 transition-all duration-150"
    >
      <span className="w-2 h-2 bg-gray-900 rotate-45 -mr-1 shrink-0" />
      <span className="bg-gray-900 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg shadow-lg whitespace-nowrap">
        {label}
      </span>
    </span>
  );
}

export function AdminSidebar({
  role = 'admin',
  collapsed: controlledCollapsed,
  onToggleCollapse,
  isOpenMobile = false,
  onCloseMobile,
}: {
  role?: 'admin' | 'juri' | 'operator' | 'media';
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}) {
  const pathname = usePathname();
  const [internalCollapsed, setInternalCollapsed] = useState(false);

  const isControlled = typeof controlledCollapsed === 'boolean';
  const collapsed = isControlled ? controlledCollapsed : internalCollapsed;
  const handleToggleCollapse = () => {
    if (onToggleCollapse) {
      onToggleCollapse();
    } else {
      setInternalCollapsed((prev) => !prev);
    }
  };

  // On mobile drawer, always render expanded labels for readability
  const isCollapsedDesktop = collapsed && !isOpenMobile;
  const menuItems =
    role === 'juri'
      ? juriMenuItems
      : role === 'operator'
        ? operatorMenuItems
        : adminMenuItems;

  useEffect(() => {
    if (!isOpenMobile || !onCloseMobile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpenMobile, onCloseMobile]);

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/50 z-40 md:hidden backdrop-blur-xs transition-opacity"
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'fixed left-0 top-0 h-screen bg-white border-r border-gray-100 flex flex-col z-50 transition-all duration-300 ease-in-out shadow-sm',
          'w-64',
          collapsed ? 'md:w-16' : 'md:w-64',
          isOpenMobile ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        {/* Header */}
        <div
          className={cn(
            'h-16 px-3.5 border-b border-gray-100 flex items-center shrink-0',
            isCollapsedDesktop ? 'justify-center' : 'justify-between'
          )}
        >
          <Link
            href="/admin"
            onClick={onCloseMobile}
            className="group relative flex items-center gap-2.5 min-w-0"
          >
            <div className="w-9 h-9 rounded-full bg-[#C8102E] flex items-center justify-center shrink-0 shadow-sm">
              <Trophy className="h-5 w-5 text-white" />
            </div>
            {!isCollapsedDesktop && (
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-black tracking-tight text-gray-900 leading-tight truncate">
                  POOMSAE <span className="text-[#C8102E]">ONLINE</span>
                </span>
                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider truncate">
                  {role === 'admin'
                    ? 'Arena Scoring Console'
                    : role === 'juri'
                      ? 'Stasiun Juri'
                      : 'Operator Arena'}
                </span>
              </div>
            )}
            {isCollapsedDesktop && <CollapsedTooltip label="POOMSAE ONLINE" />}
          </Link>

          {/* Mobile close button */}
          <button
            type="button"
            onClick={onCloseMobile}
            className="md:hidden p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 cursor-pointer"
            aria-label="Tutup Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <Suspense fallback={<nav className="flex-1 py-4 px-2.5 space-y-1.5" />}>
          <SidebarNav
            menuItems={menuItems}
            pathname={pathname}
            collapsed={isCollapsedDesktop}
            onCloseMobile={onCloseMobile}
          />
        </Suspense>

        {/* Bottom Status Indicator Only */}
        <div className="group relative px-3 py-3 border-t border-gray-100 bg-gray-50/70 shrink-0">
          <div className="flex items-center justify-center gap-2 text-[10px] font-bold text-gray-500 tracking-wide">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            {!isCollapsedDesktop && <span className="truncate">SYNC: REALTIME ACTIVE</span>}
          </div>
          {isCollapsedDesktop && <CollapsedTooltip label="SYNC: REALTIME ACTIVE" />}
        </div>

        {/* Collapse toggle (Tablet & Desktop) */}
        <button
          type="button"
          onClick={handleToggleCollapse}
          className="group hidden md:flex absolute -right-3 top-20 w-6 h-6 bg-white border border-gray-200 rounded-full items-center justify-center shadow-sm hover:bg-gray-50 hover:border-gray-300 z-50 text-gray-600 transition-colors cursor-pointer"
          aria-label={collapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
          <CollapsedTooltip label={collapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'} />
        </button>
      </aside>
    </>
  );
}

function SidebarNav({
  menuItems,
  pathname,
  collapsed,
  onCloseMobile,
}: {
  menuItems: MenuItem[];
  pathname: string;
  collapsed: boolean;
  onCloseMobile?: () => void;
}) {
  const searchParams = useSearchParams();
  const currentTab = searchParams.get('tab');

  return (
    <nav
      className={cn(
        'flex-1 py-4 space-y-1.5',
        collapsed ? 'px-2 overflow-visible' : 'px-3 overflow-y-auto'
      )}
    >
      {menuItems.map((item) => {
        const [itemPath, itemQuery] = item.href.split('?');
        const itemTab = itemQuery ? new URLSearchParams(itemQuery).get('tab') : null;
        const normalizedPathname = pathname.replace(/\/$/, '') || '/';
        const normalizedCurrentTab = currentTab === 'klasemen' ? 'rekap' : currentTab;
        const effectiveAdminTab =
          normalizedPathname === '/admin' ? normalizedCurrentTab || 'verifikasi' : normalizedCurrentTab;
        const targetTab = itemTab || (itemPath === '/admin' ? 'verifikasi' : null);
        const isActive = targetTab
          ? normalizedPathname === itemPath && effectiveAdminTab === targetTab
          : normalizedPathname === itemPath;
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onCloseMobile}
            aria-label={collapsed ? item.label : undefined}
            className={cn(
              'group relative flex items-center rounded-xl text-xs font-bold transition-all',
              collapsed ? 'justify-center p-2.5' : 'gap-3 px-3.5 py-2.5',
              isActive
                ? item.danger
                  ? 'bg-red-800 text-white shadow-md'
                  : 'bg-[#C8102E] text-white shadow-md'
                : item.danger
                  ? 'text-red-600 hover:bg-red-50 hover:text-red-700'
                  : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
            {collapsed && <CollapsedTooltip label={item.label} />}
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminTopbar({
  title,
  onToggleMobileMenu,
}: {
  title?: string;
  onToggleMobileMenu?: () => void;
}) {
  const router = useRouter();
  const { signOutFirebase } = useFirebaseAuth();

  const handleLogout = async () => {
    clearAllSessions();
    await signOutFirebase();
    router.push('/login');
  };

  return (
    <header className="h-16 bg-white border-b border-gray-100 flex items-center justify-between gap-2 px-3 sm:px-6 sticky top-0 z-30 shadow-xs w-full">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        {/* Mobile Hamburger Button */}
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="md:hidden p-2 rounded-lg text-gray-700 hover:bg-gray-100 shrink-0 cursor-pointer"
          aria-label="Buka Menu Navigasi"
        >
          <Menu className="w-5 h-5" />
        </button>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-[#C8102E] bg-gray-100 px-2.5 sm:px-3 py-1.5 rounded-lg shrink-0 transition-colors"
          title="Kembali ke Beranda"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Beranda</span>
        </Link>

        {title ? (
          <span className="font-black text-gray-900 text-xs sm:text-base truncate min-w-0">
            {title}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <span className="text-[11px] sm:text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 sm:px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
          <span className="hidden sm:inline">SERVER</span> ONLINE
        </span>
        <button
          type="button"
          onClick={handleLogout}
          className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-[#C8102E] text-white hover:bg-[#9B0C23] transition-colors flex items-center gap-1.5 text-xs font-bold cursor-pointer shadow-xs shrink-0"
          title="Keluar / Logout"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Keluar</span>
        </button>
      </div>
    </header>
  );
}

export function AdminLayout({
  children,
  role = 'admin',
  title,
}: {
  children: React.ReactNode;
  role?: 'admin' | 'juri' | 'operator' | 'media';
  title?: string;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7F7FB] overflow-x-clip">
      <AdminSidebar
        role={role}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        isOpenMobile={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />
      <div
        className={cn(
          'min-h-screen flex flex-col transition-[margin] duration-300 ease-in-out',
          collapsed ? 'md:ml-16' : 'md:ml-64'
        )}
      >
        <AdminTopbar
          title={title}
          onToggleMobileMenu={() => setMobileMenuOpen(true)}
        />
        <main className="flex-1 w-full min-w-0 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
