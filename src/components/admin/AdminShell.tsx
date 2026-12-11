import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Trophy,
  ArrowDownLeft,
  ArrowUpRight,
  Users,
  Settings,
  FileText,
  ArrowLeft,
  Menu,
  X,
  ShieldAlert,
  Globe,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  subscribeAllDeposits,
  subscribeAllUsers,
  subscribeAllWithdrawals,
  subscribeAuditLogs,
} from '../../lib/firestoreService';
import { t } from '../../lib/i18n';
import type {
  AuditLog,
  DepositRequest,
  TournamentMatch,
  UserProfile,
  WithdrawalRequest,
} from '../../types';
import { AdminDashboard } from './AdminDashboard';
import { AdminMatches } from './AdminMatches';
import { AdminDeposits } from './AdminDeposits';
import { AdminWithdrawals } from './AdminWithdrawals';
import { AdminUsers } from './AdminUsers';
import { AdminSettings } from './AdminSettings';
import { AdminAuditLogs } from './AdminAuditLogs';

export type AdminTab =
  | 'dashboard'
  | 'matches'
  | 'deposits'
  | 'withdrawals'
  | 'users'
  | 'settings'
  | 'audit';

interface AdminShellProps {
  activeTab: AdminTab;
  onNavigateTab: (tab: AdminTab) => void;
  onExitAdmin: () => void;
  matches: TournamentMatch[];
}

export function AdminShell({
  activeTab,
  onNavigateTab,
  onExitAdmin,
  matches,
}: AdminShellProps) {
  const {
    firebaseUser,
    isAdmin,
    loading,
    language,
    setLanguage,
    setAuthModalOpen,
  } = useAuth();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    if (!isAdmin) return;
    const u1 = subscribeAllUsers(setUsers);
    const u2 = subscribeAllDeposits(setDeposits);
    const u3 = subscribeAllWithdrawals(setWithdrawals);
    const u4 = subscribeAuditLogs(setAuditLogs);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [isAdmin]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-600 flex items-center justify-center text-sm">
        {t(language, 'loading')}
      </div>
    );
  }

  if (!firebaseUser || !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-7 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Admin Access Required</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            This console is restricted to accounts with{' '}
            <span className="font-mono text-slate-800">role == admin</span> verified in Firestore.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            {!firebaseUser && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs"
              >
                {t(language, 'signIn')}
              </button>
            )}
            <button
              type="button"
              onClick={onExitAdmin}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-semibold text-xs"
            >
              {t(language, 'backToArena')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pendingDeposits = deposits.filter((d) => d.status === 'pending').length;
  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending').length;

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'dashboard', label: t(language, 'adminDashboard'), icon: LayoutDashboard },
    { id: 'matches', label: t(language, 'adminMatches'), icon: Trophy },
    { id: 'deposits', label: t(language, 'adminDeposits'), icon: ArrowDownLeft, count: pendingDeposits },
    { id: 'withdrawals', label: t(language, 'adminWithdrawals'), icon: ArrowUpRight, count: pendingWithdrawals },
    { id: 'users', label: t(language, 'adminUsers'), icon: Users },
    { id: 'settings', label: t(language, 'adminSettings'), icon: Settings },
    { id: 'audit', label: t(language, 'adminAudit'), icon: FileText },
  ];

  const activeItem = navItems.find((n) => n.id === activeTab);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Admin Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-[260px] bg-white border-r border-slate-200 flex flex-col transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-[56px] px-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-bold text-base text-slate-900">
            <Trophy className="w-5 h-5 text-amber-600" />
            <span>LudoArena Admin</span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigateTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${active ? 'text-emerald-600' : 'text-slate-500'}`} />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="text-xs font-mono font-bold text-amber-700 tabular-nums">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-slate-800 flex items-center justify-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t(language, 'backToArena')}</span>
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[56px] px-4 sm:px-6 border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 border border-slate-200 text-slate-700"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>Admin</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{activeItem?.label}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
            className="min-h-[36px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <span>{language === 'en' ? 'বাংলা' : 'EN'}</span>
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <AdminDashboard
              users={users}
              matches={matches}
              deposits={deposits}
              withdrawals={withdrawals}
              onNavigateTab={onNavigateTab}
            />
          )}
          {activeTab === 'matches' && <AdminMatches matches={matches} />}
          {activeTab === 'deposits' && <AdminDeposits deposits={deposits} />}
          {activeTab === 'withdrawals' && <AdminWithdrawals withdrawals={withdrawals} />}
          {activeTab === 'users' && <AdminUsers users={users} />}
          {activeTab === 'settings' && <AdminSettings />}
          {activeTab === 'audit' && <AdminAuditLogs logs={auditLogs} />}
        </main>
      </div>
    </div>
  );
}
