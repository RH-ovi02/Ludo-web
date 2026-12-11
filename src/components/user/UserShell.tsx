import React, { useState } from 'react';
import {
  Trophy,
  Swords,
  Wallet,
  User,
  Bell,
  Shield,
  BookOpen,
  AlertOctagon,
  MailCheck,
  Wrench,
  Globe,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../lib/i18n';

export type UserTab = 'arena' | 'matches' | 'wallet' | 'notifications' | 'rules' | 'profile';

interface UserShellProps {
  activeTab: UserTab;
  onNavigate: (tab: UserTab) => void;
  onOpenAdmin: () => void;
  children: React.ReactNode;
}

export function UserShell({
  activeTab,
  onNavigate,
  onOpenAdmin,
  children,
}: UserShellProps) {
  const {
    firebaseUser,
    profile,
    settings,
    unreadCount,
    isAdmin,
    isVerified,
    connectionError,
    retryConnection,
    language,
    setLanguage,
    setAuthModalOpen,
    resendVerificationEmail,
    refreshUserSession,
  } = useAuth();

  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);

  const totalBalance = (profile?.depositBalance || 0) + (profile?.winningBalance || 0);
  const announcementText =
    language === 'bn'
      ? settings.announcementBn || settings.announcement
      : settings.announcement;

  const handleResend = async () => {
    try {
      await resendVerificationEmail();
      setVerifyFeedback(
        language === 'bn'
          ? 'ভেরিফিকেশন লিংক ইমেইলে পাঠানো হয়েছে।'
          : 'Verification link sent to your email.'
      );
    } catch {
      setVerifyFeedback(
        language === 'bn'
          ? 'কিছুক্ষণ পর আবার চেষ্টা করুন।'
          : 'Please wait a moment before requesting another email.'
      );
    }
  };

  if (settings.maintenanceMode && !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mx-auto">
            <Wrench className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">{t(language, 'maintenanceTitle')}</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {t(language, 'maintenanceDesc')}
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
              className="px-4 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-200 transition-colors"
            >
              {language === 'en' ? 'বাংলা' : 'English'}
            </button>
            {!firebaseUser && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
              >
                Admin Sign In
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col pb-20 md:pb-8">
      {/* Top Bar Contract: crisp white sticky header */}
      <header className="sticky top-0 z-30 h-[56px] bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('arena')}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <Trophy className="w-5 h-5 text-emerald-600" />
            <span>{t(language, 'brand')}</span>
          </button>

          {/* Zone 2: Concise Nav Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => onNavigate('arena')}
              className={`whitespace-nowrap shrink-0 py-1.5 transition-colors ${
                activeTab === 'arena'
                  ? 'text-slate-950 font-semibold border-b-2 border-emerald-600'
                  : 'hover:text-slate-900'
              }`}
            >
              {t(language, 'arena')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('matches')}
              className={`whitespace-nowrap shrink-0 py-1.5 transition-colors ${
                activeTab === 'matches'
                  ? 'text-slate-950 font-semibold border-b-2 border-emerald-600'
                  : 'hover:text-slate-900'
              }`}
            >
              {t(language, 'myMatches')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className={`whitespace-nowrap shrink-0 py-1.5 transition-colors ${
                activeTab === 'wallet'
                  ? 'text-slate-950 font-semibold border-b-2 border-emerald-600'
                  : 'hover:text-slate-900'
              }`}
            >
              {t(language, 'wallet')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('rules')}
              className={`whitespace-nowrap shrink-0 py-1.5 transition-colors ${
                activeTab === 'rules'
                  ? 'text-slate-950 font-semibold border-b-2 border-emerald-600'
                  : 'hover:text-slate-900'
              }`}
            >
              {t(language, 'rules')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className={`whitespace-nowrap shrink-0 py-1.5 transition-colors ${
                activeTab === 'profile'
                  ? 'text-slate-950 font-semibold border-b-2 border-emerald-600'
                  : 'hover:text-slate-900'
              }`}
            >
              {t(language, 'profile')}
            </button>
          </nav>

          {/* Zone 3: Right Controls & Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
              className="min-h-[38px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              aria-label="Toggle language"
            >
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <span>{language === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>

            {firebaseUser && (
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 transition-colors"
                aria-label={t(language, 'notifications')}
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="min-h-[38px] px-3 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t(language, 'adminPanel')}</span>
                <span className="sm:hidden">Admin</span>
              </button>
            )}

            {firebaseUser ? (
              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors shadow-xs"
              >
                ৳{totalBalance.toLocaleString()}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[38px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs whitespace-nowrap shrink-0 transition-colors shadow-xs"
              >
                {t(language, 'signIn')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-6 pb-8 space-y-6">
        {connectionError && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
            <span>{connectionError}</span>
            <button
              type="button"
              onClick={retryConnection}
              className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap shrink-0"
            >
              {language === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry Connection'}
            </button>
          </div>
        )}

        {announcementText && activeTab !== 'arena' && (
          <div className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-700 flex items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-emerald-700 font-semibold shrink-0">
                {language === 'bn' ? 'ঘোষণা:' : 'Notice:'}
              </span>
              <span className="leading-snug truncate">{announcementText}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rules')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t(language, 'rules')}</span>
            </button>
          </div>
        )}

        {profile?.isBanned && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-sm text-rose-900">
            <AlertOctagon className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-rose-950">{t(language, 'bannedTitle')}</div>
              <p className="text-xs text-rose-800 mt-0.5">
                {profile.banReason || t(language, 'bannedDesc')}
              </p>
            </div>
          </div>
        )}

        {firebaseUser && !isVerified && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <MailCheck className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-amber-950">
                  {t(language, 'verifyEmailTitle')}
                </div>
                <p className="text-xs text-amber-800 mt-0.5">
                  {verifyFeedback || t(language, 'verifyEmailDesc')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResend}
                className="px-3 py-2 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-medium whitespace-nowrap"
              >
                {t(language, 'resendVerification')}
              </button>
              <button
                type="button"
                onClick={() => void refreshUserSession()}
                className="px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap"
              >
                {t(language, 'refreshStatus')}
              </button>
            </div>
          </div>
        )}

        {children}
      </main>

      {/* Fixed Mobile Bottom Tab Bar (58px + safe area) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe">
        <div className="grid grid-cols-4 h-[58px] items-center">
          <button
            type="button"
            onClick={() => onNavigate('arena')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'arena' ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            <Trophy className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight">{t(language, 'arena')}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('matches')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'matches' ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            <Swords className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight">{t(language, 'myMatches')}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('wallet')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'wallet' ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            <Wallet className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight">{t(language, 'wallet')}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'profile' ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight">{t(language, 'profile')}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
