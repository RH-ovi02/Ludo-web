import React, { useMemo } from 'react';
import {
  Users,
  ArrowDownLeft,
  ArrowUpRight,
  Trophy,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../lib/i18n';
import type {
  DepositRequest,
  TournamentMatch,
  UserProfile,
  WithdrawalRequest,
} from '../../types';
import type { AdminTab } from './AdminShell';

interface AdminDashboardProps {
  users: UserProfile[];
  matches: TournamentMatch[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  onNavigateTab: (tab: AdminTab) => void;
}

export function AdminDashboard({
  users,
  matches,
  deposits,
  withdrawals,
  onNavigateTab,
}: AdminDashboardProps) {
  const { settings, language } = useAuth();

  const stats = useMemo(() => {
    const approvedDep = deposits
      .filter((d) => d.status === 'approved')
      .reduce((acc, d) => acc + d.amount, 0);
    const pendingDepCount = deposits.filter((d) => d.status === 'pending').length;

    const paidWd = withdrawals
      .filter((w) => w.status === 'paid')
      .reduce((acc, w) => acc + w.amount, 0);
    const pendingWdCount = withdrawals.filter((w) => w.status === 'pending').length;

    const activeMatches = matches.filter(
      (m) => m.status === 'upcoming' || m.status === 'live'
    ).length;

    const grossEntryRevenue = matches
      .filter((m) => m.status !== 'cancelled')
      .reduce((acc, m) => acc + m.entryFee * m.joinedCount, 0);

    const prizeLiability = matches
      .filter((m) => m.status === 'completed')
      .reduce((acc, m) => acc + m.prizePool, 0);

    const commissionEst = Math.round(
      (grossEntryRevenue * (settings.commissionPercent || 10)) / 100
    );

    const netProfit = Math.max(grossEntryRevenue - prizeLiability, commissionEst);

    return {
      totalUsers: users.length,
      approvedDep,
      pendingDepCount,
      paidWd,
      pendingWdCount,
      activeMatches,
      netProfit,
    };
  }, [users, matches, deposits, withdrawals, settings.commissionPercent]);

  const kpis = [
    {
      label: t(language, 'totalUsers'),
      value: stats.totalUsers.toLocaleString(),
      icon: Users,
      accent: 'text-slate-900',
    },
    {
      label: t(language, 'totalDeposits'),
      value: `৳${stats.approvedDep.toLocaleString()}`,
      icon: ArrowDownLeft,
      accent: 'text-emerald-700',
    },
    {
      label: t(language, 'totalWithdrawals'),
      value: `৳${stats.paidWd.toLocaleString()}`,
      icon: ArrowUpRight,
      accent: 'text-amber-600',
    },
    {
      label: t(language, 'activeMatches'),
      value: stats.activeMatches.toLocaleString(),
      icon: Trophy,
      accent: 'text-slate-900',
    },
    {
      label: t(language, 'platformProfit'),
      value: `৳${stats.netProfit.toLocaleString()}`,
      icon: TrendingUp,
      accent: 'text-emerald-700',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 shadow-2xs"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{k.label}</span>
                <Icon className="w-4 h-4 text-slate-400" />
              </div>
              <div className={`text-2xl font-extrabold font-mono tabular-nums ${k.accent}`}>
                {k.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Action Queues */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4 shadow-2xs">
          <div>
            <div className="text-xs text-slate-500">Pending Deposit Verification</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
              {stats.pendingDepCount}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('deposits')}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            Review Deposits
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4 shadow-2xs">
          <div>
            <div className="text-xs text-slate-500">Pending Withdrawal Payouts</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
              {stats.pendingWdCount}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('withdrawals')}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            Process Payouts
          </button>
        </div>
      </div>

      {/* Payment Mode Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-slate-900">
            Active Payment Mode:{' '}
            <span className="text-emerald-700 uppercase font-mono">
              {settings.paymentMode === 'automatic' ? 'PayPulse Automatic' : 'Manual TrxID'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {settings.paymentMode === 'manual'
              ? 'Players submit TrxID manually for admin approval.'
              : 'PayPulse Automatic Gateway (bKash / Nagad / Rocket) with signed HMAC-SHA256 webhooks & self-service invoice review.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('deposits')}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            PayPulse Invoices
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('settings')}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-slate-800"
          >
            Configure Settings
          </button>
        </div>
      </div>
    </div>
  );
}
