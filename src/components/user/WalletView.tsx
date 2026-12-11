import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Check,
  Upload,
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  requestWithdrawalAtomic,
  submitDepositAtomic,
  subscribeUserDeposits,
  subscribeUserTransactions,
  subscribeUserWithdrawals,
  uploadScreenshotFile,
} from '../../lib/firestoreService';
import { t } from '../../lib/i18n';
import type {
  DepositRequest,
  WalletTransaction,
  WithdrawalRequest,
} from '../../types';

async function safeReadJson<T extends Record<string, unknown>>(
  resp: Response
): Promise<T & { error?: string }> {
  const rawText = await resp.text();
  if (rawText.trimStart().startsWith('<')) {
    if (rawText.includes('__cookie_check') || rawText.includes('_aistudio-iframe')) {
      throw new Error(
        'Preview session expired or blocked cookies. Please reload the page and try again.'
      );
    }
    if (rawText.includes('id="root"') || resp.status === 404) {
      throw new Error(
        'Payment /api backend is not running on this URL (received HTML page instead of JSON).'
      );
    }
    throw new Error(
      `Payment server returned an HTML page (HTTP ${resp.status}). Please refresh and try again.`
    );
  }
  try {
    return JSON.parse(rawText) as T & { error?: string };
  } catch {
    throw new Error(resp.ok ? 'Invalid server response format.' : `Payment request failed (${resp.status}).`);
  }
}

export function WalletView() {
  const {
    firebaseUser,
    profile,
    settings,
    language,
    setAuthModalOpen,
    isVerified,
  } = useAuth();

  const [tab, setTab] = useState<'deposit' | 'withdraw' | 'history'>('deposit');
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);

  const enabledMethods = settings.paymentMethods.filter((m) => m.enabled);
  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    enabledMethods[0]?.id || 'bkash'
  );
  const [depAmount, setDepAmount] = useState('');
  const [trxId, setTrxId] = useState('');
  const [senderNumber, setSenderNumber] = useState('');
  const [depFile, setDepFile] = useState<File | null>(null);

  const [wdMethod, setWdMethod] = useState('bKash');
  const [wdAccount, setWdAccount] = useState('');
  const [wdAmount, setWdAmount] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [selectedAutoMethod, setSelectedAutoMethod] = useState<'BKASH' | 'NAGAD' | 'ROCKET'>('BKASH');

  const [gatewaySession, setGatewaySession] = useState<{
    invoiceId: string;
    trxId: string;
    provider: string;
    paymentMethod: 'BKASH' | 'NAGAD' | 'ROCKET';
    amount: number;
    mode: 'live' | 'sandbox';
    paymentUrl?: string;
  } | null>(null);

  const [pendingLiveInvoice, setPendingLiveInvoice] = useState<{
    invoiceId: string;
    gatewayStatus?: string;
    amount?: number;
    paymentMethod?: string;
  } | null>(null);

  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.some((m) => m.id === selectedMethodId)) {
      setSelectedMethodId(enabledMethods[0].id);
    }
  }, [enabledMethods, selectedMethodId]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubDep = subscribeUserDeposits(firebaseUser.uid, setDeposits);
    const unsubWd = subscribeUserWithdrawals(firebaseUser.uid, setWithdrawals);
    const unsubTx = subscribeUserTransactions(firebaseUser.uid, setTransactions);
    return () => {
      unsubDep();
      unsubWd();
      unsubTx();
    };
  }, [firebaseUser]);

  const checkLiveInvoiceStatus = async (invoiceId: string) => {
    if (!firebaseUser) return;
    setError(null);
    setBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const resp = await fetch(`/api/payments/status/${encodeURIComponent(invoiceId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeReadJson<{
        error?: string;
        invoiceId?: string;
        trxId?: string;
        amount?: number;
        paymentMethod?: string;
        gatewayStatus?: string;
        autoCredited?: boolean;
        status?: 'pending' | 'paid' | 'failed';
      }>(resp);
      if (!resp.ok || !data.invoiceId) {
        throw new Error(data.error || 'Invoice session not found.');
      }
      if (data.status === 'paid' && data.trxId && data.amount) {
        if (!data.autoCredited) {
          try {
            await submitDepositAtomic({
              uid: firebaseUser.uid,
              userName: profile?.displayName || firebaseUser.displayName || 'Player',
              method: `${data.paymentMethod || 'PayPulse'} (PayPulse)`,
              mode: 'automatic',
              amount: data.amount,
              trxId: data.trxId,
              gatewayInvoiceId: data.invoiceId,
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message.toLowerCase() : '';
            if (!msg.includes('already submitted')) {
              throw err;
            }
          }
        }
        setPendingLiveInvoice(null);
        setSuccess(
          language === 'bn'
            ? data.autoCredited
              ? `৳${data.amount} PayPulse পেমেন্ট ভেরিফাই হয়েছে (TrxID: ${data.trxId}) এবং আপনার ব্যালেন্সে অটো যুক্ত হয়েছে!`
              : `PayPulse পেমেন্ট ভেরিফাই হয়েছে (TrxID: ${data.trxId}) এবং ডিপোজিট তালিকায় যুক্ত হয়েছে।`
            : data.autoCredited
            ? `PayPulse payment of ৳${data.amount} verified (TrxID: ${data.trxId}) and credited to your Deposit Balance!`
            : `PayPulse payment verified (TrxID: ${data.trxId}) and recorded in ledger.`
        );
      } else if (data.status === 'failed') {
        setPendingLiveInvoice(null);
        setError(
          language === 'bn'
            ? `পেমেন্ট গেটওয়ে থেকে ব্যর্থ/বাতিল হয়েছে (${data.gatewayStatus || 'FAILED'})।`
            : `Gateway reported this payment as ${data.gatewayStatus || 'failed'}.`
        );
      } else {
        setPendingLiveInvoice({
          invoiceId: data.invoiceId,
          gatewayStatus: data.gatewayStatus || 'CREATED',
          amount: data.amount,
          paymentMethod: data.paymentMethod,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify invoice status.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!firebaseUser) return;
    const params = new URLSearchParams(window.location.search);
    const invoice = params.get('invoice');
    const cancelled = params.get('cancelled');
    if (cancelled) {
      setError(
        language === 'bn'
          ? 'পেমেন্ট বাতিল করা হয়েছে।'
          : 'Gateway payment was cancelled.'
      );
      window.history.replaceState({}, '', '/wallet');
      return;
    }
    if (invoice) {
      window.history.replaceState({}, '', '/wallet');
      void checkLiveInvoiceStatus(invoice);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  if (!firebaseUser || !profile) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-xs">
        <Wallet className="w-10 h-10 text-emerald-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">{t(language, 'wallet')}</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {language === 'bn'
            ? 'আপনার ডিপোজিট ও উইনিং ব্যালেন্স দেখতে এবং টাকা লেনদেন করতে লগইন করুন।'
            : 'Sign in to manage your Deposit & Winning balances, submit deposits, and withdraw winnings.'}
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm"
        >
          {t(language, 'signIn')}
        </button>
      </div>
    );
  }

  const activeMethod =
    enabledMethods.find((m) => m.id === selectedMethodId) || enabledMethods[0];

  const handleCopyNumber = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleManualDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!isVerified) {
      setError(t(language, 'verifyEmailDesc'));
      return;
    }
    const amt = Number(depAmount);
    if (!Number.isFinite(amt) || amt < settings.minDeposit || amt > settings.maxDeposit) {
      setError(
        `Deposit amount must be between ৳${settings.minDeposit} and ৳${settings.maxDeposit}.`
      );
      return;
    }
    if (!activeMethod) {
      setError('No deposit method available.');
      return;
    }

    setBusy(true);
    try {
      let screenshotUrl: string | undefined;
      if (depFile) {
        screenshotUrl = await uploadScreenshotFile(
          depFile,
          `deposits/${firebaseUser.uid}_${Date.now()}.jpg`
        );
      }

      await submitDepositAtomic({
        uid: firebaseUser.uid,
        userName: profile.displayName,
        method: activeMethod.name,
        mode: 'manual',
        amount: amt,
        trxId,
        senderNumber,
        screenshotUrl,
      });

      setDepAmount('');
      setTrxId('');
      setSenderNumber('');
      setDepFile(null);
      setSuccess(
        language === 'bn'
          ? 'ডিপোজিট অনুরোধ জমা হয়েছে! অ্যাডমিন যাচাইয়ের পর ব্যালেন্স যোগ হবে।'
          : 'Deposit submitted! Balance will be credited once verified by admin.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit deposit.');
    } finally {
      setBusy(false);
    }
  };

  const handleInitiateAutoGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!isVerified) {
      setError(t(language, 'verifyEmailDesc'));
      return;
    }
    const amt = Number(depAmount);
    if (!Number.isFinite(amt) || amt < settings.minDeposit || amt > settings.maxDeposit) {
      setError(
        `Deposit amount must be between ৳${settings.minDeposit} and ৳${settings.maxDeposit}.`
      );
      return;
    }

    setBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const resp = await fetch('/api/payments/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amount: amt,
          provider: settings.autoGatewayProvider,
          paymentMethod: selectedAutoMethod,
          fullName: profile.displayName,
          email: profile.email || firebaseUser.email,
          phone: profile.phone,
        }),
      });
      const data = await safeReadJson<{
        error?: string;
        invoiceId?: string;
        trxId?: string;
        provider?: string;
        paymentMethod?: 'BKASH' | 'NAGAD' | 'ROCKET';
        mode?: 'live' | 'sandbox';
        paymentUrl?: string;
      }>(resp);
      if (!resp.ok || !data.invoiceId) {
        throw new Error(data.error || 'Failed to initiate PayPulse checkout.');
      }

      if (data.mode === 'live' && data.paymentUrl) {
        const parsedCheckout = new URL(data.paymentUrl);
        if (parsedCheckout.protocol !== 'https:') {
          throw new Error('Gateway returned an insecure checkout URL.');
        }
        window.location.assign(parsedCheckout.toString());
        return;
      }

      setGatewaySession({
        invoiceId: data.invoiceId,
        trxId: data.trxId || data.invoiceId,
        provider: data.provider || settings.autoGatewayProvider,
        paymentMethod: data.paymentMethod || selectedAutoMethod,
        amount: amt,
        mode: 'sandbox',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gateway error.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteSandboxGateway = async () => {
    if (!gatewaySession) return;
    setError(null);
    setBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const resp = await fetch('/api/payments/sandbox-complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ invoiceId: gatewaySession.invoiceId }),
      });
      const data = await safeReadJson<{
        error?: string;
        trxId: string;
        amount: number;
        provider: string;
        paymentMethod?: string;
        invoiceId: string;
        autoCredited?: boolean;
      }>(resp);
      if (!resp.ok) throw new Error(data.error || 'Webhook verification failed.');

      if (!data.autoCredited) {
        await submitDepositAtomic({
          uid: firebaseUser.uid,
          userName: profile.displayName,
          method: `${data.paymentMethod || gatewaySession.paymentMethod} (PayPulse)`,
          mode: 'automatic',
          amount: data.amount,
          trxId: data.trxId,
          gatewayInvoiceId: data.invoiceId,
        });
      }

      setGatewaySession(null);
      setDepAmount('');
      setSuccess(
        language === 'bn'
          ? data.autoCredited
            ? 'PayPulse ওয়েবহুক ভেরিফাই হয়েছে এবং ব্যালেন্সে অটো যুক্ত হয়েছে!'
            : 'PayPulse ওয়েবহুক ভেরিফাই হয়েছে এবং ডিপোজিট রেকর্ড জমা হয়েছে।'
          : data.autoCredited
          ? 'PayPulse webhook verified! Balance credited automatically.'
          : 'PayPulse webhook verified! Deposit queued in ledger.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to complete gateway payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!isVerified) {
      setError(t(language, 'verifyEmailDesc'));
      return;
    }
    const amt = Number(wdAmount);
    if (!Number.isFinite(amt) || amt < settings.minWithdraw || amt > settings.maxWithdraw) {
      setError(
        `Withdrawal amount must be between ৳${settings.minWithdraw} and ৳${settings.maxWithdraw}.`
      );
      return;
    }
    if (amt > profile.winningBalance) {
      setError(
        language === 'bn'
          ? 'উইনিং ব্যালেন্স পর্যাপ্ত নয়।'
          : 'Insufficient Winning Balance.'
      );
      return;
    }

    setBusy(true);
    try {
      await requestWithdrawalAtomic({
        uid: firebaseUser.uid,
        userName: profile.displayName,
        method: wdMethod,
        accountNumber: wdAccount,
        amount: amt,
      });
      setWdAmount('');
      setWdAccount('');
      setSuccess(
        language === 'bn'
          ? 'উইথড্র অনুরোধ পাঠানো হয়েছে!'
          : 'Withdrawal request submitted and locked from Winning Balance.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit withdrawal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dual Balance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t(language, 'depositBalance')}</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-slate-900">
            ৳{profile.depositBalance.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-500">
            {language === 'bn'
              ? 'শুধুমাত্র টুর্নামেন্ট এন্ট্রি ফির জন্য ব্যবহারযোগ্য'
              : 'Playable for tournament entries only'}
          </p>
        </div>

        <div className="bg-white border border-amber-200 rounded-2xl p-5 space-y-1.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-amber-700">
            <span className="font-medium">{t(language, 'winningBalance')}</span>
            <ArrowUpRight className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-amber-600">
            ৳{profile.winningBalance.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-500">
            {language === 'bn'
              ? 'যেকোনো সময় উইথড্র অথবা ম্যাচ খেলতে পারবেন'
              : 'Available for withdrawal & tournament entries'}
          </p>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="grid grid-cols-3 sm:inline-grid p-1 rounded-xl bg-slate-200/75 border border-slate-200">
        {(['deposit', 'withdraw', 'history'] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              setTab(item);
              setError(null);
              setSuccess(null);
            }}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === item
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item === 'history' ? t(language, 'transactions') : t(language, item)}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {/* DEPOSIT TAB */}
      {tab === 'deposit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-5 shadow-2xs">
            {settings.paymentMode === 'manual' ? (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">
                    {t(language, 'manualModeTitle')}
                  </h2>
                  <span className="text-xs font-mono text-slate-500">
                    ৳{settings.minDeposit}–৳{settings.maxDeposit}
                  </span>
                </div>

                {/* Method Selector */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-700">
                    {t(language, 'selectMethod')}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {enabledMethods.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMethodId(m.id)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                          selectedMethodId === m.id
                            ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Admin Account Instructions */}
                {activeMethod && (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-500">
                          {activeMethod.name} · {activeMethod.accountType}
                        </div>
                        <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
                          {activeMethod.accountNumber}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyNumber(activeMethod.id, activeMethod.accountNumber)
                        }
                        className="min-h-[38px] px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-emerald-700 flex items-center gap-1.5"
                      >
                        {copiedId === activeMethod.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedId === activeMethod.id
                            ? t(language, 'copied')
                            : t(language, 'copyCode')}
                        </span>
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {language === 'bn' && activeMethod.instructionsBn
                        ? activeMethod.instructionsBn
                        : activeMethod.instructions}
                    </p>
                  </div>
                )}

                <form onSubmit={handleManualDeposit} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t(language, 'amount')}
                      </label>
                      <input
                        type="number"
                        required
                        min={settings.minDeposit}
                        max={settings.maxDeposit}
                        value={depAmount}
                        onChange={(e) => setDepAmount(e.target.value)}
                        placeholder={`${settings.minDeposit}`}
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t(language, 'trxId')}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={4}
                        maxLength={64}
                        value={trxId}
                        onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                        placeholder="e.g. BL89K2M10P"
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono uppercase text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t(language, 'senderNumber')}
                    </label>
                    <input
                      type="text"
                      maxLength={30}
                      value={senderNumber}
                      onChange={(e) => setSenderNumber(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t(language, 'screenshotOptional')}
                    </label>
                    <label className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 hover:border-emerald-600 text-xs text-slate-700 flex items-center justify-center gap-2 cursor-pointer">
                      <Upload className="w-4 h-4 text-emerald-600" />
                      <span className="truncate">
                        {depFile ? depFile.name : 'Choose payment screenshot'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setDepFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-colors disabled:opacity-60"
                  >
                    {busy ? t(language, 'loading') : t(language, 'submitDeposit')}
                  </button>
                </form>
              </>
            ) : (
              /* Automatic PayPulse Gateway Mode */
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {t(language, 'autoModeTitle')}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {language === 'bn'
                        ? 'PayPulse অটো পেমেন্ট (bKash / Nagad / Rocket ইনস্ট্যান্ট ভেরিফাই)'
                        : 'PayPulse Instant Checkout (bKash · Nagad · Rocket)'}
                    </p>
                  </div>
                  <CreditCard className="w-5 h-5 text-emerald-600" />
                </div>

                {!gatewaySession ? (
                  <form onSubmit={handleInitiateAutoGateway} className="space-y-4">
                    {pendingLiveInvoice && (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                        <div className="text-xs font-semibold text-amber-900">
                          {language === 'bn'
                            ? `ইনভয়েস ${pendingLiveInvoice.invoiceId} এখনো যাচাই হচ্ছে (${pendingLiveInvoice.gatewayStatus || 'PENDING'})।`
                            : `Invoice ${pendingLiveInvoice.invoiceId} status: ${pendingLiveInvoice.gatewayStatus || 'PENDING'}.`}
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void checkLiveInvoiceStatus(pendingLiveInvoice.invoiceId)}
                          className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs"
                        >
                          {language === 'bn' ? 'স্ট্যাটাস রিফ্রেশ করুন' : 'Refresh Receipt Status'}
                        </button>
                      </div>
                    )}

                    {/* PayPulse Wallet Method Selector */}
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-slate-700">
                        {t(language, 'selectMethod')}
                      </label>
                      <div className="grid grid-cols-3 gap-2.5">
                        {([
                          { id: 'BKASH', label: 'bKash' },
                          { id: 'NAGAD', label: 'Nagad' },
                          { id: 'ROCKET', label: 'Rocket' },
                        ] as const).map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setSelectedAutoMethod(pm.id)}
                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                              selectedAutoMethod === pm.id
                                ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-medium text-slate-700">
                          {t(language, 'amount')}
                        </label>
                        <span className="text-[11px] font-mono text-slate-500">
                          ৳{settings.minDeposit}–৳{settings.maxDeposit}
                        </span>
                      </div>
                      <input
                        type="number"
                        required
                        min={settings.minDeposit}
                        max={settings.maxDeposit}
                        value={depAmount}
                        onChange={(e) => setDepAmount(e.target.value)}
                        placeholder={`${settings.minDeposit}`}
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                      {language === 'bn'
                        ? 'পেমেন্ট বাটনে চাপ দিলে আপনাকে PayPulse চেকআউট পেজে নিয়ে যাওয়া হবে। সেখানে নম্বর দেখে টাকা পাঠিয়ে TrxID দিলেই ব্যালেন্স অটো যুক্ত হবে।'
                        : 'Clicking Pay opens your PayPulse checkout page. Send money there and submit your TrxID for instant balance credit.'}
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-colors disabled:opacity-60"
                    >
                      {busy
                        ? t(language, 'loading')
                        : language === 'bn'
                        ? `${selectedAutoMethod === 'BKASH' ? 'bKash' : selectedAutoMethod === 'NAGAD' ? 'Nagad' : 'Rocket'} দিয়ে পেমেন্ট করুন`
                        : `Pay via PayPulse (${selectedAutoMethod === 'BKASH' ? 'bKash' : selectedAutoMethod === 'NAGAD' ? 'Nagad' : 'Rocket'})`}
                    </button>
                  </form>
                ) : (
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>PayPulse Checkout Session Ready (Sandbox Preview)</span>
                    </div>
                    <div className="text-xs text-slate-700 font-mono space-y-1">
                      <div>Method: {gatewaySession.paymentMethod}</div>
                      <div>Invoice: {gatewaySession.invoiceId}</div>
                      <div>TrxID: {gatewaySession.trxId}</div>
                      <div>Amount: ৳{gatewaySession.amount}</div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCompleteSandboxGateway}
                        className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                      >
                        {busy ? t(language, 'loading') : 'Confirm & Verify Webhook'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setGatewaySession(null)}
                        className="px-4 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                      >
                        {t(language, 'cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Recent Deposits List */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-2xs">
            <h3 className="text-sm font-bold text-slate-900">
              {language === 'bn' ? 'সাম্প্রতিক ডিপোজিট' : 'Recent Deposits'}
            </h3>
            {deposits.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                {language === 'bn' ? 'কোনো ডিপোজিট নেই।' : 'No deposit requests yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {deposits.slice(0, 8).map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {d.method} · <span className="font-mono">{d.trxId}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {d.adminNote || (d.mode === 'automatic' ? 'Auto Gateway' : 'Manual TrxID')}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        ৳{d.amount}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          d.status === 'approved'
                            ? 'text-emerald-700'
                            : d.status === 'rejected'
                            ? 'text-rose-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {t(language, d.status)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* WITHDRAW TAB */}
      {tab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleWithdraw}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">{t(language, 'withdraw')}</h2>
              <span className="text-xs font-mono text-slate-500">
                ৳{settings.minWithdraw}–৳{settings.maxWithdraw}
              </span>
            </div>

            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
              {t(language, 'winningOnlyNote')}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {['bKash', 'Nagad', 'Rocket', 'Binance'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setWdMethod(m)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    wdMethod === m
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t(language, 'accountNumber')}
              </label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={40}
                value={wdAccount}
                onChange={(e) => setWdAccount(e.target.value)}
                placeholder="017XXXXXXXX or Binance Pay ID"
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t(language, 'amount')}
              </label>
              <input
                type="number"
                required
                min={settings.minWithdraw}
                max={Math.min(settings.maxWithdraw, Math.max(settings.minWithdraw, profile.winningBalance))}
                value={wdAmount}
                onChange={(e) => setWdAmount(e.target.value)}
                placeholder={`${settings.minWithdraw}`}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            <button
              type="submit"
              disabled={busy || profile.winningBalance < settings.minWithdraw}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-colors disabled:opacity-50"
            >
              {busy ? t(language, 'loading') : t(language, 'submitWithdraw')}
            </button>
          </form>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-2xs">
            <h3 className="text-sm font-bold text-slate-900">
              {language === 'bn' ? 'সাম্প্রতিক উইথড্র' : 'Recent Withdrawals'}
            </h3>
            {withdrawals.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                {language === 'bn' ? 'কোনো উইথড্র নেই।' : 'No withdrawal requests yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {withdrawals.slice(0, 8).map((w) => (
                  <div key={w.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {w.method} · <span className="font-mono">{w.accountNumber}</span>
                      </div>
                      {w.adminNote && (
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {w.adminNote}
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        ৳{w.amount}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          w.status === 'paid'
                            ? 'text-emerald-700'
                            : w.status === 'rejected'
                            ? 'text-rose-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {t(language, w.status)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* HISTORY TAB */}
      {tab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          {transactions.length === 0 ? (
            <p className="text-sm text-slate-500 py-10 text-center">
              {language === 'bn' ? 'কোনো লেনদেনের ইতিহাস নেই।' : 'No wallet transactions yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {transactions.map((tx) => {
                const isCredit =
                  tx.type === 'deposit' ||
                  tx.type === 'match_win' ||
                  tx.type === 'withdraw_refund' ||
                  tx.type === 'admin_credit';
                return (
                  <div
                    key={tx.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {tx.description}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {tx.type.replace('_', ' ').toUpperCase()} · {tx.walletBucket}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-bold font-mono tabular-nums ${
                          isCredit ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {isCredit ? '+' : '-'}৳{tx.amount}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        Bal: ৳{tx.balanceAfter}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
