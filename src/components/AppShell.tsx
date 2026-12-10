import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Search,
  AlertCircle,
  Camera,
  Sparkles,
  Bell,
  FolderOpen,
  ShieldCheck,
  ShieldAlert,
  User,
  LogOut,
  Menu,
  X,
  Plus,
} from 'lucide-react';
import type { AppPage, UserProfile } from '../types';
import { APPLE_EASE, MagneticButton } from './MotionPrimitives';
import { ThemeToggle } from './ThemeToggle';

interface AppShellProps {
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
  profile: UserProfile | null;
  isAdmin: boolean;
  isEmailVerified: boolean;
  unreadNotifications: number;
  activeMatchesCount: number;
  onLogout: () => Promise<void>;
  onResendVerification: () => Promise<void>;
  onRefreshVerification: () => Promise<void>;
  children: React.ReactNode;
}

const PAGE_LABELS: Record<AppPage, string> = {
  landing: 'Home',
  login: 'Sign In',
  register: 'Create Account',
  dashboard: 'Overview & Live Tracking',
  'report-lost': 'I Lost Something',
  'report-found': 'I Found Something',
  search: 'Search Found Items',
  'item-detail': 'Item Details',
  matches: 'Potential Matches',
  notifications: 'Notifications',
  'my-reports': 'My Reports & History',
  'claim-verify': 'My Claims & Verification',
  admin: 'Admin Console',
  account: 'Account',
};

export function AppShell({
  currentPage,
  onNavigate,
  profile,
  isAdmin,
  isEmailVerified,
  unreadNotifications,
  activeMatchesCount,
  onLogout,
  onResendVerification,
  onRefreshVerification,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState('');

  const navItems: Array<{
    id: AppPage;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'report-lost', label: 'I Lost Something', icon: AlertCircle },
    { id: 'report-found', label: 'I Found Something', icon: Camera },
    { id: 'search', label: 'Search Found Items', icon: Search },
    { id: 'matches', label: 'Potential Matches', icon: Sparkles, count: activeMatchesCount },
    { id: 'claim-verify', label: 'My Claims', icon: ShieldCheck },
    { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadNotifications },
    { id: 'my-reports', label: 'Reports & History', icon: FolderOpen },
    { id: 'admin', label: 'Admin Console', icon: ShieldAlert, adminOnly: true },
    { id: 'account', label: 'Account', icon: User },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || isAdmin);

  const handleNav = (page: AppPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  const renderSidebar = () => (
    <div className="flex flex-col h-full bg-[#F5F5F7] dark:bg-[#141416] text-[#1D1D1F] dark:text-[#F5F5F7]">
      <div className="h-14 px-5 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => handleNav('landing')}
          className="text-[18px] font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7] hover:text-[#0071E3] dark:hover:text-[#0A84FF] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Retrace
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden apple-btn p-1.5 text-[#86868B] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Sidebar navigation">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active =
            currentPage === item.id ||
            (currentPage === 'item-detail' && item.id === 'search');
          return (
            <button
              key={item.id}
              type="button"
              data-active={active ? 'true' : 'false'}
              onClick={() => handleNav(item.id)}
              className={`group apple-sidebar-link w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-[#242427] text-[#0071E3] dark:text-[#0A84FF] shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.35)]'
                  : 'text-[#1D1D1F]/75 dark:text-[#F5F5F7]/75'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors duration-200 ${
                    active
                      ? 'text-[#0071E3] dark:text-[#0A84FF]'
                      : 'text-[#86868B] dark:text-[#98989D] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                    active
                      ? 'text-[#0071E3] dark:text-[#0A84FF]'
                      : 'text-[#86868B] dark:text-[#98989D] group-hover:text-[#1D1D1F] dark:group-hover:text-[#F5F5F7]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3">
        <div className="px-2">
          <p className="text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
            {profile?.displayName || 'Campus Member'}
          </p>
          <p className="text-[11px] text-[#86868B] dark:text-[#98989D] truncate mt-0.5">
            {profile?.email || ''}
          </p>
        </div>

        <ThemeToggle variant="segmented" className="w-full justify-between grid grid-cols-2" />

        <button
          type="button"
          onClick={onLogout}
          className="apple-btn w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#86868B] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] rounded-xl cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0 btn-icon" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white dark:bg-[#0B0B0D] flex">
      {/* macOS-style Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 border-r border-black/[0.06] dark:border-white/[0.08] fixed inset-y-0 left-0 z-30">
        {renderSidebar()}
      </aside>

      {/* Smooth Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black/35 dark:bg-black/60 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.28, ease: APPLE_EASE }}
              className="relative w-72 max-w-[82vw] h-full z-10 shadow-2xl"
            >
              {renderSidebar()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-[252px] flex flex-col min-w-0 bg-white dark:bg-[#0B0B0D]">
        <header className="sticky top-0 z-20 h-14 bg-white/80 dark:bg-[#0B0B0D]/80 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden apple-btn p-2 -ml-2 text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C1F] rounded-lg cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-1.5 text-[13px] text-[#86868B] dark:text-[#98989D] min-w-0">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="apple-nav-link text-[13px] font-medium text-[#86868B] dark:text-[#98989D] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Workspace
              </button>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate px-1">
                {PAGE_LABELS[currentPage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
            <MagneticButton
              onClick={() => onNavigate('report-lost')}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium rounded-full whitespace-nowrap cursor-pointer ${
                currentPage === 'report-lost'
                  ? 'apple-btn-primary bg-[#0071E3] text-white'
                  : 'apple-btn-secondary bg-[#F5F5F7] dark:bg-[#1C1C1F] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] border border-transparent dark:border-white/[0.08]'
              }`}
            >
              I Lost Something
            </MagneticButton>
            <MagneticButton
              onClick={() => onNavigate('report-found')}
              className="apple-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 btn-icon" />
              I Found Something
            </MagneticButton>
          </div>
        </header>

        {!isEmailVerified && (
          <div className="bg-[#FFF8EB] dark:bg-[#FF9F0A]/12 border-b border-[#F5D7A1] dark:border-[#FF9F0A]/25 px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400E] dark:text-[#FFB340]">
            <div>
              <span className="font-semibold">Verify your email address</span> to submit reports,
              run AI matching, and verify ownership claims.
              {verifyNotice && (
                <span className="ml-2 text-[#B45309] dark:text-[#FFD60A]">({verifyNotice})</span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={async () => {
                  await onResendVerification();
                  setVerifyNotice('Verification email sent');
                }}
                className="font-semibold underline hover:text-[#78350F] dark:hover:text-white cursor-pointer whitespace-nowrap"
              >
                Resend Link
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onRefreshVerification();
                  setVerifyNotice('Status refreshed');
                }}
                className="apple-btn apple-btn-dark px-3 py-1 font-medium bg-[#1D1D1F] dark:bg-[#F5F5F7] text-white dark:text-[#1D1D1F] rounded-full hover:bg-black dark:hover:bg-white cursor-pointer whitespace-nowrap"
              >
                Check Status
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-8 lg:px-10 py-8 max-w-[1220px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
