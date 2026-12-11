import React, { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import {
  adminMarkWithdrawalPaid,
  adminRejectWithdrawal,
} from '../../lib/firestoreService';
import type { WithdrawalRequest } from '../../types';

export function AdminWithdrawals({ withdrawals }: { withdrawals: WithdrawalRequest[] }) {
  const [filter, setFilter] = useState<'pending' | 'paid' | 'rejected' | 'all'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<WithdrawalRequest | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const filtered = withdrawals.filter((w) => (filter === 'all' ? true : w.status === filter));

  const handleMarkPaid = async (wd: WithdrawalRequest) => {
    setBusyId(wd.id);
    try {
      await adminMarkWithdrawalPaid(wd.id, 'Payout sent');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await adminRejectWithdrawal(rejectTarget.id, rejectNote);
      setRejectTarget(null);
      setRejectNote('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Withdrawal Payouts</h1>
          <p className="text-xs text-slate-500">
            Rejecting a withdrawal automatically refunds the amount to the player&apos;s Winning Balance.
          </p>
        </div>

        <div className="inline-grid grid-cols-4 p-1 rounded-xl bg-slate-200/75 border border-slate-200">
          {(['pending', 'paid', 'rejected', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                filter === tab
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Player</th>
                <th className="py-3 px-4 font-semibold">Method</th>
                <th className="py-3 px-4 font-semibold">Account Number</th>
                <th className="py-3 px-4 font-semibold text-right">Amount</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No {filter} withdrawals found.
                  </td>
                </tr>
              ) : (
                filtered.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{w.userName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{w.userId.slice(0, 10)}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-medium">{w.method}</td>
                    <td className="py-3 px-4 font-mono text-amber-700 font-medium">{w.accountNumber}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      ৳{w.amount}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold capitalize ${
                          w.status === 'paid'
                            ? 'text-emerald-700'
                            : w.status === 'rejected'
                            ? 'text-rose-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {w.status}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {w.status === 'pending' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === w.id}
                            onClick={() => void handleMarkPaid(w)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Mark Paid</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === w.id}
                            onClick={() => setRejectTarget(w)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reject & Refund</span>
                          </button>
                        </div>
                      ) : (
                        <div className="text-right text-[11px] text-slate-500">
                          {w.adminNote || 'Processed'}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setRejectTarget(null)}
        >
          <form
            onSubmit={handleReject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              Reject & Refund ৳{rejectTarget.amount}
            </h3>
            <div>
              <label className="block text-slate-700 font-medium mb-1">Reason for rejection</label>
              <input
                type="text"
                required
                maxLength={200}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="e.g. Invalid bKash personal number"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === rejectTarget.id}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
              >
                Reject & Refund
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
