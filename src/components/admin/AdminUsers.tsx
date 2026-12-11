import React, { useState } from 'react';
import { Search, Ban, CheckCircle, Wallet, X } from 'lucide-react';
import {
  adminAdjustUserBalance,
  adminToggleBanUser,
} from '../../lib/firestoreService';
import type { UserProfile } from '../../types';

export function AdminUsers({ users }: { users: UserProfile[] }) {
  const [query, setQuery] = useState('');
  const [adjustUser, setAdjustUser] = useState<UserProfile | null>(null);
  const [bucket, setBucket] = useState<'deposit' | 'winning'>('deposit');
  const [direction, setDirection] = useState<'add' | 'deduct'>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = users.filter((u) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      u.displayName.toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q) ||
      (u.ludoUsername || '').toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q)
    );
  });

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustUser) return;
    setError(null);
    setBusy(true);
    try {
      await adminAdjustUserBalance({
        uid: adjustUser.uid,
        bucket,
        direction,
        amount: Number(amount),
        reason,
      });
      setAdjustUser(null);
      setAmount('');
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Players ({users.length})</h1>
          <p className="text-xs text-slate-500">
            Search players, manage ban status, or perform audited balance adjustments.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, phone, Ludo ID..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Player</th>
                <th className="py-3 px-4 font-semibold">Contact / Ludo ID</th>
                <th className="py-3 px-4 font-semibold text-right">Deposit Bal</th>
                <th className="py-3 px-4 font-semibold text-right">Winning Bal</th>
                <th className="py-3 px-4 font-semibold text-right">W / P</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">
                      {u.displayName} {u.role === 'admin' ? '(Admin)' : ''}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">{u.uid.slice(0, 12)}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="text-slate-700">{u.email || u.phone || '—'}</div>
                    <div className="text-[11px] text-slate-500">
                      Ludo: {u.ludoUsername || 'Not set'}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    ৳{u.depositBalance}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-600 font-semibold">
                    ৳{u.winningBalance}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {u.matchesWon}/{u.matchesPlayed}
                  </td>
                  <td className="py-3 px-4">
                    <span className={`font-semibold ${u.isBanned ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {u.isBanned ? 'Banned' : 'Active'}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustUser(u);
                          setError(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-emerald-700 font-semibold flex items-center gap-1"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>Adjust</span>
                      </button>
                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() =>
                            void adminToggleBanUser(
                              u,
                              !u.isBanned,
                              u.isBanned ? 'Restored by admin' : 'Suspended by admin'
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 ${
                            u.isBanned
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                          }`}
                        >
                          {u.isBanned ? (
                            <>
                              <CheckCircle className="w-3.5 h-3.5" />
                              <span>Unban</span>
                            </>
                          ) : (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              <span>Ban</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {adjustUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setAdjustUser(null)}
        >
          <form
            onSubmit={handleAdjustSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Adjust Wallet — {adjustUser.displayName}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustUser(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 font-medium mb-1">Wallet Bucket</label>
                <select
                  value={bucket}
                  onChange={(e) => setBucket(e.target.value as 'deposit' | 'winning')}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
                >
                  <option value="deposit">Deposit (৳{adjustUser.depositBalance})</option>
                  <option value="winning">Winning (৳{adjustUser.winningBalance})</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">Action</label>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'add' | 'deduct')}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
                >
                  <option value="add">Add (+)</option>
                  <option value="deduct">Deduct (-)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-medium mb-1">Amount (BDT)</label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-medium mb-1">Audit Reason (Required)</label>
              <input
                type="text"
                required
                maxLength={180}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Bonus reward / dispute settlement"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustUser(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {busy ? 'Applying...' : 'Apply & Log'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
