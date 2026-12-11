import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  RefreshCw,
  Search,
  Send,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  adminApproveDeposit,
  adminApprovePayPulseInvoice,
  adminRejectDeposit,
} from '../../lib/firestoreService';
import type { DepositRequest } from '../../types';

interface PayPulseInvoice {
  invoiceId: string;
  userId: string;
  userName: string;
  userPhone?: string;
  userEmail?: string;
  amount: number;
  currency?: string;
  paymentMethod: string;
  transactionId: string;
  senderNumber: string;
  receivingNumber?: string;
  status: string;
  reason: string;
  webhookStatus?: string;
  paymentUrl?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  localCredited?: boolean;
}

function makePayPulseDepositDocId(invoiceId: string): string {
  const safe = invoiceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return `pp_${safe}`.slice(0, 128);
}

async function safeReadJson<T extends Record<string, unknown>>(
  resp: Response
): Promise<T & { error?: string }> {
  const rawText = await resp.text();
  if (rawText.trimStart().startsWith('<')) {
    if (rawText.includes('__cookie_check') || rawText.includes('_aistudio-iframe')) {
      throw new Error(
        'Preview session expired or blocked cookies. Reload the page and sign in again.'
      );
    }
    if (rawText.includes('id="root"') || resp.status === 404) {
      throw new Error(
        'Backend /api server is not active on this URL (received HTML page instead of JSON). Open the live Node server URL rather than static-only hosting.'
      );
    }
    throw new Error(
      `Backend API returned an HTML page (HTTP ${resp.status}). Refresh the page or check that the Node server is running.`
    );
  }
  try {
    return JSON.parse(rawText) as T & { error?: string };
  } catch {
    throw new Error(resp.ok ? 'Invalid JSON response.' : `Request failed (${resp.status}).`);
  }
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString();
}

export function AdminDeposits({ deposits }: { deposits: DepositRequest[] }) {
  const { firebaseUser, settings } = useAuth();

  const [section, setSection] = useState<'paypulse' | 'manual'>(
    settings.paymentMode === 'automatic' ? 'paypulse' : 'manual'
  );

  // Manual deposits state
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<DepositRequest | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  // PayPulse Merchant Invoices state
  const [ppConfigured, setPpConfigured] = useState<boolean>(true);
  const [ppInvoices, setPpInvoices] = useState<PayPulseInvoice[]>([]);
  const [ppLoading, setPpLoading] = useState(false);
  const [ppError, setPpError] = useState<string | null>(null);
  const [ppSuccess, setPpSuccess] = useState<string | null>(null);
  const [ppFilter, setPpFilter] = useState<'all' | 'pending' | 'uncredited' | 'completed' | 'failed'>('all');
  const [ppSearch, setPpSearch] = useState('');

  // Inspect single invoice modal
  const [inspectInvoice, setInspectInvoice] = useState<PayPulseInvoice | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Approve / Reject modal for PayPulse invoice
  const [ppModal, setPpModal] = useState<{
    mode: 'approve' | 'reject';
    invoice: PayPulseInvoice;
  } | null>(null);
  const [ppModalTrx, setPpModalTrx] = useState('');
  const [ppModalReason, setPpModalReason] = useState('');

  const fetchPayPulseInvoices = useCallback(async () => {
    if (!firebaseUser) return;
    setPpLoading(true);
    setPpError(null);
    try {
      const token = await firebaseUser.getIdToken();
      let resp = await fetch('/api/admin/paypulse/invoices?limit=100', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 502 || resp.status === 503) {
        await new Promise((r) => setTimeout(r, 1500));
        resp = await fetch('/api/admin/paypulse/invoices?limit=100', {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      const data = await safeReadJson<{
        configured?: boolean;
        invoices?: PayPulseInvoice[];
        message?: string;
        error?: string;
      }>(resp);
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load PayPulse invoices.');
      }
      setPpConfigured(data.configured !== false);
      setPpInvoices(Array.isArray(data.invoices) ? data.invoices : []);
    } catch (err) {
      setPpError(err instanceof Error ? err.message : 'Unable to load PayPulse invoices.');
    } finally {
      setPpLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    void fetchPayPulseInvoices();
  }, [fetchPayPulseInvoices]);

  const isPpCompleted = (status: string) =>
    ['COMPLETED', 'PAID', 'VALID', 'SUCCESS', 'APPROVED'].includes(status.toUpperCase());
  const isPpFailed = (status: string) =>
    ['EXPIRED', 'FAILED', 'REJECTED', 'CANCELLED', 'CANCELED'].includes(status.toUpperCase());

  const isInvoiceLocallyCredited = (inv: PayPulseInvoice): boolean => {
    if (inv.localCredited) return true;
    const expectedId = makePayPulseDepositDocId(inv.invoiceId);
    return deposits.some(
      (d) =>
        d.status === 'approved' &&
        (d.gatewayInvoiceId === inv.invoiceId || d.id === expectedId)
    );
  };

  const filteredManual = deposits.filter((d) => (filter === 'all' ? true : d.status === filter));
  const pendingManualCount = deposits.filter((d) => d.status === 'pending').length;
  const ppNeedsActionCount = ppInvoices.filter(
    (inv) =>
      (!isPpCompleted(inv.status) && !isPpFailed(inv.status)) ||
      (isPpCompleted(inv.status) && !isInvoiceLocallyCredited(inv))
  ).length;

  const filteredPayPulse = ppInvoices.filter((inv) => {
    if (ppFilter === 'pending' && (isPpCompleted(inv.status) || isPpFailed(inv.status))) return false;
    if (ppFilter === 'uncredited' && (!isPpCompleted(inv.status) || isInvoiceLocallyCredited(inv))) return false;
    if (ppFilter === 'completed' && !isPpCompleted(inv.status)) return false;
    if (ppFilter === 'failed' && !isPpFailed(inv.status)) return false;
    if (ppSearch.trim()) {
      const q = ppSearch.trim().toLowerCase();
      return (
        inv.invoiceId.toLowerCase().includes(q) ||
        inv.userName.toLowerCase().includes(q) ||
        inv.userId.toLowerCase().includes(q) ||
        inv.transactionId.toLowerCase().includes(q) ||
        inv.senderNumber.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleManualApprove = async (dep: DepositRequest) => {
    setBusyId(dep.id);
    try {
      await adminApproveDeposit(dep.id, 'Verified by admin');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await adminRejectDeposit(rejectTarget.id, rejectNote);
      setRejectTarget(null);
      setRejectNote('');
    } finally {
      setBusyId(null);
    }
  };

  const openPayPulseModal = (mode: 'approve' | 'reject', invoice: PayPulseInvoice) => {
    setPpError(null);
    setPpSuccess(null);
    setInspectInvoice(null);
    setPpModal({ mode, invoice });
    setPpModalTrx(invoice.transactionId || '');
    setPpModalReason(mode === 'reject' ? '' : 'Verified by site admin');
  };

  const handleInspectInvoice = async (inv: PayPulseInvoice) => {
    setInspectInvoice(inv);
    if (!firebaseUser) return;
    setInspectLoading(true);
    try {
      const token = await firebaseUser.getIdToken();
      const resp = await fetch(`/api/admin/paypulse/invoices/${encodeURIComponent(inv.invoiceId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeReadJson<{ ok?: boolean; invoice?: PayPulseInvoice; error?: string }>(resp);
      if (resp.ok && data.invoice) {
        setInspectInvoice(data.invoice);
      }
    } catch {
      // keep list snapshot if inspect call fails
    } finally {
      setInspectLoading(false);
    }
  };

  const handleResendWebhook = async (inv: PayPulseInvoice) => {
    if (!firebaseUser) return;
    setBusyId(`wh_${inv.invoiceId}`);
    setPpError(null);
    setPpSuccess(null);
    try {
      const token = await firebaseUser.getIdToken();
      const resp = await fetch(
        `/api/admin/paypulse/invoices/${encodeURIComponent(inv.invoiceId)}/resend-webhook`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await safeReadJson<{ ok?: boolean; message?: string; error?: string }>(resp);
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Failed to resend signed webhook.');
      }
      setPpSuccess(data.message || `Signed webhook re-sent for invoice ${inv.invoiceId}.`);
    } catch (err) {
      setPpError(err instanceof Error ? err.message : 'Unable to resend webhook.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreditCompletedInvoice = async (inv: PayPulseInvoice) => {
    if (!inv.userId || inv.amount <= 0) {
      setPpError(
        `Invoice ${inv.invoiceId} does not include a player UID or positive amount in its PayPulse metadata.`
      );
      return;
    }
    setBusyId(inv.invoiceId);
    setPpError(null);
    setPpSuccess(null);
    try {
      const res = await adminApprovePayPulseInvoice({
        invoiceId: inv.invoiceId,
        userId: inv.userId,
        userName: inv.userName,
        amount: inv.amount,
        method: `${inv.paymentMethod || 'PayPulse'} (PayPulse)`,
        trxId: inv.transactionId || inv.invoiceId,
        adminNote: 'Synced & credited from PayPulse Completed invoice',
      });
      setPpSuccess(
        res.alreadyCredited
          ? `Invoice ${inv.invoiceId} is already credited in wallet.`
          : `৳${inv.amount} credited to ${inv.userName}'s Deposit Balance (${inv.invoiceId}).`
      );
      setInspectInvoice((prev) =>
        prev && prev.invoiceId === inv.invoiceId ? { ...prev, localCredited: true } : prev
      );
      await fetchPayPulseInvoices();
    } catch (err) {
      setPpError(err instanceof Error ? err.message : 'Failed to credit player wallet.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePayPulseReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !ppModal) return;
    const { mode, invoice } = ppModal;
    const approve = mode === 'approve';

    setBusyId(invoice.invoiceId);
    setPpError(null);
    setPpSuccess(null);

    try {
      const token = await firebaseUser.getIdToken();
      const resp = await fetch(
        `/api/admin/paypulse/invoices/${encodeURIComponent(invoice.invoiceId)}/manual-review`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            approve,
            transactionId: ppModalTrx.trim() || undefined,
            reason: ppModalReason.trim() || undefined,
            userId: invoice.userId,
            userName: invoice.userName,
            amount: invoice.amount,
            paymentMethod: invoice.paymentMethod,
          }),
        }
      );

      const data = await safeReadJson<{
        ok?: boolean;
        autoCredited?: boolean;
        alreadyCredited?: boolean;
        creditError?: string;
        error?: string;
      }>(resp);

      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'PayPulse review request failed.');
      }

      let statusMessage = '';
      if (approve) {
        if (data.autoCredited) {
          statusMessage = data.alreadyCredited
            ? `Invoice ${invoice.invoiceId} approved (player wallet already credited).`
            : `Invoice ${invoice.invoiceId} approved & ৳${invoice.amount} credited to ${invoice.userName}'s Deposit Balance.`;
        } else if (!isInvoiceLocallyCredited(invoice) && invoice.userId && invoice.amount > 0) {
          const res = await adminApprovePayPulseInvoice({
            invoiceId: invoice.invoiceId,
            userId: invoice.userId,
            userName: invoice.userName,
            amount: invoice.amount,
            method: `${invoice.paymentMethod || 'PayPulse'} (PayPulse)`,
            trxId: ppModalTrx.trim() || invoice.transactionId || invoice.invoiceId,
            adminNote: ppModalReason.trim() || 'Approved via PayPulse Admin Review',
          });
          statusMessage = res.alreadyCredited
            ? `Invoice ${invoice.invoiceId} approved on PayPulse (wallet already credited).`
            : `Invoice ${invoice.invoiceId} approved & ৳${invoice.amount} credited to ${invoice.userName}'s Deposit Balance.`;
        } else {
          statusMessage = `Invoice ${invoice.invoiceId} approved on PayPulse.`;
        }
      } else {
        const matchingPending = deposits.find(
          (d) => d.gatewayInvoiceId === invoice.invoiceId && d.status === 'pending'
        );
        if (matchingPending) {
          await adminRejectDeposit(
            matchingPending.id,
            ppModalReason.trim() || 'Rejected via PayPulse Admin Review'
          );
        }
        statusMessage = `Invoice ${invoice.invoiceId} rejected on PayPulse.`;
      }

      setPpModal(null);
      setPpSuccess(statusMessage);
      await fetchPayPulseInvoices();
    } catch (err) {
      setPpError(err instanceof Error ? err.message : 'Failed to process PayPulse review.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Deposits &amp; PayPulse Invoices</h1>
          <p className="text-xs text-slate-500">
            Self-service Approve/Reject, 1-click Wallet Sync, Inspect &amp; Resend Webhook for PayPulse invoices, or verify manual TrxID deposits.
          </p>
        </div>

        {/* Section Switcher */}
        <div className="inline-grid grid-cols-2 p-1 rounded-xl bg-slate-200/75 border border-slate-200">
          <button
            type="button"
            onClick={() => setSection('paypulse')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              section === 'paypulse'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>PayPulse Invoices</span>
            {ppNeedsActionCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                  section === 'paypulse'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {ppNeedsActionCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSection('manual')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              section === 'manual'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Manual &amp; Ledger</span>
            {pendingManualCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                  section === 'manual'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {pendingManualCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* SECTION 1: PAYPULSE MERCHANT INVOICES (SELF-SERVICE APPROVE / REJECT) */}
      {section === 'paypulse' && (
        <div className="space-y-4">
          {ppError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold">{ppError}</div>
                {ppError.toUpperCase().includes('INVALID_API_KEY') && (
                  <p className="text-[11px] text-rose-700">
                    Check <code className="font-mono font-semibold">PAYPULSE_API_KEY</code> (and{' '}
                    <code className="font-mono font-semibold">CUSTOM_GATEWAY_API_KEY</code>) in AI Studio Secrets—copy an active{' '}
                    <code className="font-mono">pp_live_...</code> key from PayPulse Admin →{' '}
                    <strong>Clients &amp; API Keys</strong> without quotes or <code className="font-mono">Bearer</code>.
                  </p>
                )}
              </div>
            </div>
          )}

          {ppSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{ppSuccess}</span>
            </div>
          )}

          {!ppConfigured ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2 shadow-2xs">
              <CreditCard className="w-8 h-8 text-amber-600 mx-auto" />
              <div className="text-sm font-bold text-slate-900">
                PayPulse Live API Credentials Not Connected Yet
              </div>
              <p className="text-xs text-slate-600 max-w-lg mx-auto">
                Add <code className="font-mono text-emerald-700">PAYPULSE_BASE_URL</code>,{' '}
                <code className="font-mono text-emerald-700">PAYPULSE_API_KEY</code>, and{' '}
                <code className="font-mono text-emerald-700">PAYMENT_WEBHOOK_SECRET</code> in your server environment secrets to manage PayPulse merchant invoices here.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ppSearch}
                    onChange={(e) => setPpSearch(e.target.value)}
                    placeholder="Search invoice, player, TrxID..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-200/75 border border-slate-200">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'pending', label: 'Pending' },
                        { id: 'uncredited', label: 'Needs Credit' },
                        { id: 'completed', label: 'Completed' },
                        { id: 'failed', label: 'Failed' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPpFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                          ppFilter === tab.id
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={ppLoading}
                    onClick={() => void fetchPayPulseInvoices()}
                    className="h-9 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${ppLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Invoice ID</th>
                        <th className="py-3 px-4 font-semibold">Player</th>
                        <th className="py-3 px-4 font-semibold">Method</th>
                        <th className="py-3 px-4 font-semibold">TrxID</th>
                        <th className="py-3 px-4 font-semibold text-right">Amount</th>
                        <th className="py-3 px-4 font-semibold">Gateway &amp; Wallet</th>
                        <th className="py-3 px-4 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ppLoading && ppInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-slate-500">
                            Loading PayPulse invoices...
                          </td>
                        </tr>
                      ) : filteredPayPulse.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-slate-500">
                            No PayPulse invoices match this filter.
                          </td>
                        </tr>
                      ) : (
                        filteredPayPulse.map((inv) => {
                          const completed = isPpCompleted(inv.status);
                          const failed = isPpFailed(inv.status);
                          const creditedInDb = isInvoiceLocallyCredited(inv);
                          return (
                            <tr key={inv.invoiceId} className="hover:bg-slate-50/80">
                              <td className="py-3 px-4 font-mono text-[11px] text-slate-800">
                                <button
                                  type="button"
                                  onClick={() => void handleInspectInvoice(inv)}
                                  className="hover:text-emerald-700 hover:underline text-left"
                                  title="Inspect full PayPulse invoice"
                                >
                                  {inv.invoiceId}
                                </button>
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-semibold text-slate-900">{inv.userName}</div>
                                {inv.userId && (
                                  <div className="text-[11px] font-mono text-slate-500">
                                    {inv.userId.slice(0, 12)}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-800">
                                {inv.paymentMethod}
                                {inv.senderNumber ? (
                                  <div className="text-[11px] font-mono font-normal text-slate-500">
                                    {inv.senderNumber}
                                  </div>
                                ) : null}
                              </td>
                              <td className="py-3 px-4 font-mono text-emerald-700 font-medium">
                                {inv.transactionId || <span className="text-slate-400">—</span>}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                                ৳{inv.amount}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`font-semibold ${
                                    completed
                                      ? 'text-emerald-700'
                                      : failed
                                      ? 'text-rose-600'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {inv.status}
                                </span>
                                <div
                                  className={`text-[10px] font-medium ${
                                    creditedInDb ? 'text-emerald-600' : 'text-slate-500'
                                  }`}
                                >
                                  {creditedInDb
                                    ? 'Credited in Wallet'
                                    : completed
                                    ? 'Pending Wallet Credit'
                                    : 'Not credited'}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleInspectInvoice(inv)}
                                    title="Inspect Invoice Details"
                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>

                                  {!completed && !failed ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busyId === inv.invoiceId}
                                        onClick={() => openPayPulseModal('approve', inv)}
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Approve</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyId === inv.invoiceId}
                                        onClick={() => openPayPulseModal('reject', inv)}
                                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold flex items-center gap-1"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                        <span>Reject</span>
                                      </button>
                                    </>
                                  ) : completed ? (
                                    <>
                                      {!creditedInDb && inv.userId && (
                                        <button
                                          type="button"
                                          disabled={busyId === inv.invoiceId}
                                          onClick={() => void handleCreditCompletedInvoice(inv)}
                                          className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1"
                                        >
                                          <Wallet className="w-3.5 h-3.5" />
                                          <span>
                                            {busyId === inv.invoiceId ? 'Crediting...' : `Credit ৳${inv.amount}`}
                                          </span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={busyId === `wh_${inv.invoiceId}`}
                                        onClick={() => void handleResendWebhook(inv)}
                                        title="Resend Signed Webhook from PayPulse"
                                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 font-semibold flex items-center gap-1"
                                      >
                                        <Send className="w-3 h-3" />
                                        <span>{busyId === `wh_${inv.invoiceId}` ? 'Sending...' : 'Webhook'}</span>
                                      </button>
                                    </>
                                  ) : (
                                    <div className="text-right text-[11px] text-slate-500 max-w-[140px] truncate">
                                      {inv.reason || 'Closed'}
                                    </div>
                                  )}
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
            </>
          )}
        </div>
      )}

      {/* SECTION 2: MANUAL & SITE DEPOSIT LEDGER */}
      {section === 'manual' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <div className="inline-grid grid-cols-4 p-1 rounded-xl bg-slate-200/75 border border-slate-200">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((tab) => (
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
                    <th className="py-3 px-4 font-semibold">Method &amp; Mode</th>
                    <th className="py-3 px-4 font-semibold">TrxID</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount</th>
                    <th className="py-3 px-4 font-semibold">Proof</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredManual.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No {filter} deposits found.
                      </td>
                    </tr>
                  ) : (
                    filteredManual.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{d.userName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{d.userId.slice(0, 10)}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-900 font-medium">{d.method}</div>
                          <div className="text-[11px] text-slate-500 capitalize">
                            {d.mode} {d.senderNumber ? `· ${d.senderNumber}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-emerald-700 font-medium">{d.trxId}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                          ৳{d.amount}
                        </td>
                        <td className="py-3 px-4">
                          {d.screenshotUrl ? (
                            <a
                              href={d.screenshotUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>View</span>
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold capitalize ${
                              d.status === 'approved'
                                ? 'text-emerald-700'
                                : d.status === 'rejected'
                                ? 'text-rose-600'
                                : 'text-amber-700'
                            }`}
                          >
                            {d.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {d.status === 'pending' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === d.id}
                                onClick={() => void handleManualApprove(d)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === d.id}
                                onClick={() => setRejectTarget(d)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold flex items-center gap-1"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          ) : (
                            <div className="text-right text-[11px] text-slate-500">
                              {d.adminNote || 'Reviewed'}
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
        </div>
      )}

      {/* Inspect Single PayPulse Invoice Modal */}
      {inspectInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setInspectInvoice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">PayPulse Invoice Details</h3>
                <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                  {inspectInvoice.invoiceId}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectInvoice(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inspectLoading && (
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>Syncing live details from PayPulse server...</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <div className="text-[11px] text-slate-500">Player</div>
                <div className="font-semibold text-slate-900">{inspectInvoice.userName}</div>
                {inspectInvoice.userId && (
                  <div className="font-mono text-[10px] text-slate-500 truncate">
                    {inspectInvoice.userId}
                  </div>
                )}
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Amount &amp; Method</div>
                <div className="font-mono font-bold text-slate-900 text-sm">
                  ৳{inspectInvoice.amount} · {inspectInvoice.paymentMethod}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Gateway Status</div>
                <div className="font-semibold text-slate-900">{inspectInvoice.status}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Local Wallet Status</div>
                <div
                  className={`font-semibold ${
                    isInvoiceLocallyCredited(inspectInvoice)
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {isInvoiceLocallyCredited(inspectInvoice)
                    ? 'Credited in Deposit Balance'
                    : 'Not Credited Yet'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">TrxID</div>
                <div className="font-mono text-emerald-700">
                  {inspectInvoice.transactionId || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Sender / Wallet Number</div>
                <div className="font-mono text-slate-800">
                  {inspectInvoice.senderNumber || inspectInvoice.receivingNumber || '—'}
                </div>
              </div>
              {inspectInvoice.userPhone && (
                <div>
                  <div className="text-[11px] text-slate-500">Player Phone</div>
                  <div className="font-mono text-slate-800">{inspectInvoice.userPhone}</div>
                </div>
              )}
              {inspectInvoice.webhookStatus && (
                <div>
                  <div className="text-[11px] text-slate-500">Webhook Status</div>
                  <div className="font-mono text-slate-800">{inspectInvoice.webhookStatus}</div>
                </div>
              )}
              <div>
                <div className="text-[11px] text-slate-500">Created</div>
                <div className="text-slate-700">{formatDateTime(inspectInvoice.createdAt)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Updated</div>
                <div className="text-slate-700">{formatDateTime(inspectInvoice.updatedAt)}</div>
              </div>
            </div>

            {inspectInvoice.reason && (
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
                <span className="font-semibold">Note / Reason: </span>
                {inspectInvoice.reason}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {!isPpCompleted(inspectInvoice.status) && !isPpFailed(inspectInvoice.status) && (
                <>
                  <button
                    type="button"
                    onClick={() => openPayPulseModal('approve', inspectInvoice)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve &amp; Credit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openPayPulseModal('reject', inspectInvoice)}
                    className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold flex items-center gap-1.5"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </>
              )}

              {isPpCompleted(inspectInvoice.status) && (
                <>
                  {!isInvoiceLocallyCredited(inspectInvoice) && inspectInvoice.userId && (
                    <button
                      type="button"
                      disabled={busyId === inspectInvoice.invoiceId}
                      onClick={() => void handleCreditCompletedInvoice(inspectInvoice)}
                      className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1.5"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>Credit ৳{inspectInvoice.amount} Now</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === `wh_${inspectInvoice.invoiceId}`}
                    onClick={() => void handleResendWebhook(inspectInvoice)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-semibold flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Resend Webhook</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setInspectInvoice(null)}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PayPulse Manual Review Modal */}
      {ppModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setPpModal(null)}
        >
          <form
            onSubmit={handlePayPulseReviewSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              {ppModal.mode === 'approve'
                ? `Approve PayPulse Invoice (${ppModal.invoice.invoiceId})`
                : `Reject PayPulse Invoice (${ppModal.invoice.invoiceId})`}
            </h3>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-slate-700">
              <div>
                Player: <strong className="text-slate-900">{ppModal.invoice.userName}</strong>
              </div>
              <div>
                Amount:{' '}
                <strong className="font-mono text-slate-900">৳{ppModal.invoice.amount}</strong> (
                {ppModal.invoice.paymentMethod})
              </div>
            </div>

            {ppModal.mode === 'approve' ? (
              <>
                <div>
                  <label className="block text-slate-700 font-medium mb-1">
                    Transaction ID (optional override / confirmation)
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={ppModalTrx}
                    onChange={(e) => setPpModalTrx(e.target.value.toUpperCase())}
                    placeholder="e.g. BL89K2M10P"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-medium mb-1">Admin Note</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={ppModalReason}
                    onChange={(e) => setPpModalReason(e.target.value)}
                    placeholder="Approved after SMS/statement check"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Reason for rejection
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={ppModalReason}
                  onChange={(e) => setPpModalReason(e.target.value)}
                  placeholder="e.g. Wrong TrxID or amount mismatch"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
                />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPpModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === ppModal.invoice.invoiceId}
                className={`px-4 py-2 rounded-xl text-white font-bold ${
                  ppModal.mode === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {busyId === ppModal.invoice.invoiceId
                  ? 'Processing...'
                  : ppModal.mode === 'approve'
                  ? 'Confirm Approve & Credit'
                  : 'Confirm Reject'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Deposit Reject Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setRejectTarget(null)}
        >
          <form
            onSubmit={handleManualRejectSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">Reject Deposit ({rejectTarget.trxId})</h3>
            <div>
              <label className="block text-slate-700 font-medium mb-1">Reason for rejection</label>
              <input
                type="text"
                required
                maxLength={200}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="e.g. TrxID not found in statement"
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
                Confirm Reject
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
