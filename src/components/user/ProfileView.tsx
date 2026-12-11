import React, { useEffect, useState } from 'react';
import {
  LogOut,
  CheckCircle2,
  Shield,
  BookOpen,
  Bell,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { updateUserProfileDetails } from '../../lib/firestoreService';
import { t } from '../../lib/i18n';
import type { UserTab } from './UserShell';

interface ProfileViewProps {
  onNavigate: (tab: UserTab) => void;
  onOpenAdmin: () => void;
}

export function ProfileView({ onNavigate, onOpenAdmin }: ProfileViewProps) {
  const {
    firebaseUser,
    profile,
    isAdmin,
    unreadCount,
    language,
    setAuthModalOpen,
    logout,
    updateAccountDisplayName,
    updateAccountPassword,
    hasPasswordProvider,
  } = useAuth();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [ludoUsername, setLudoUsername] = useState(profile?.ludoUsername || '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setPhone(profile.phone || '');
      setLudoUsername(profile.ludoUsername || '');
    }
  }, [profile]);

  if (!firebaseUser || !profile) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 max-w-md mx-auto shadow-xs">
        <img
          src="/src/assets/images/avatar_player_default_1795584056653.jpg"
          alt="Player badge"
          referrerPolicy="no-referrer"
          className="w-20 h-20 rounded-2xl object-cover mx-auto border border-slate-200 bg-slate-100"
        />
        <h2 className="text-lg font-bold text-slate-900">{t(language, 'profile')}</h2>
        <p className="text-sm text-slate-600">
          {language === 'bn'
            ? 'প্রোফাইল এবং ম্যাচ পরিসংখ্যান দেখতে সাইন ইন করুন।'
            : 'Sign in to customize your Ludo King username and track tournament wins.'}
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

  const winRate =
    profile.matchesPlayed > 0
      ? Math.round((profile.matchesWon / profile.matchesPlayed) * 100)
      : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setProfileError(null);
    try {
      await updateUserProfileDetails(firebaseUser.uid, {
        displayName,
        phone,
        ludoUsername,
      });
      await updateAccountDisplayName(displayName);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (newPassword.length < 6) {
      setPwError(
        language === 'bn'
          ? 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
          : 'New password must be at least 6 characters.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(
        language === 'bn'
          ? 'নতুন পাসওয়ার্ড দুটি মেলেনি।'
          : 'New passwords do not match.'
      );
      return;
    }

    setPwBusy(true);
    try {
      await updateAccountPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess(
        language === 'bn'
          ? 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!'
          : 'Password updated successfully!'
      );
      setTimeout(() => setPwSuccess(null), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Password update failed.';
      if (msg.includes('wrong-password') || msg.includes('invalid-credential')) {
        setPwError(
          language === 'bn'
            ? 'বর্তমান পাসওয়ার্ডটি সঠিক নয়।'
            : 'Current password is incorrect.'
        );
      } else if (msg.includes('requires-recent-login')) {
        setPwError(
          language === 'bn'
            ? 'নিরাপত্তার জন্য দয়া করে একবার লগআউট করে পুনরায় লগইন করে চেষ্টা করুন।'
            : 'For security, please sign out and sign in again before changing your password.'
        );
      } else {
        setPwError(msg);
      }
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 max-w-5xl">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-2xs h-fit">
        <div className="flex items-center gap-4">
          <img
            src="/src/assets/images/avatar_player_default_1795584056653.jpg"
            alt={profile.displayName}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0 bg-slate-100"
          />
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 truncate">{profile.displayName}</h1>
            <p className="text-xs text-slate-500 truncate">
              {profile.email || profile.phone || 'Verified Player'}
            </p>
            <div className="text-[11px] font-mono text-emerald-700 font-semibold mt-0.5 uppercase">
              Role: {profile.role}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
          <div>
            <div className="text-[11px] text-slate-500">Played</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
              {profile.matchesPlayed}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Wins</div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-600">
              {profile.matchesWon}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Win Rate</div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-700">
              {winRate}%
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between text-xs font-medium text-slate-800"
          >
            <span className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-slate-500" />
              {t(language, 'notifications')}
            </span>
            {unreadCount > 0 && (
              <span className="font-mono text-emerald-700 font-bold">{unreadCount}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('rules')}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center gap-2 text-xs font-medium text-slate-800"
          >
            <BookOpen className="w-4 h-4 text-slate-500" />
            <span>{t(language, 'rulesTitle')}</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 flex items-center gap-2 text-xs font-semibold text-amber-800"
            >
              <Shield className="w-4 h-4" />
              <span>{t(language, 'adminPanel')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 flex items-center gap-2 text-xs font-semibold text-rose-700"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(language, 'signOut')}</span>
          </button>
        </div>
      </div>

      <div className="lg:col-span-7 space-y-5">
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-2xs"
        >
          <h2 className="text-base font-bold text-slate-900">
            {language === 'bn' ? 'প্রোফাইল তথ্য ও নাম পরিবর্তন করুন' : 'Edit Profile & Name'}
          </h2>

          {saved && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{language === 'bn' ? 'প্রোফাইল ও নাম সেভ হয়েছে!' : 'Profile & name updated.'}</span>
            </div>
          )}

          {profileError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t(language, 'fullName')}
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t(language, 'ludoUsername')}
            </label>
            <input
              type="text"
              maxLength={40}
              value={ludoUsername}
              onChange={(e) => setLudoUsername(e.target.value)}
              placeholder="Exact in-game Ludo King name"
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t(language, 'phone')}
            </label>
            <input
              type="tel"
              maxLength={25}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="017XXXXXXXX"
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-colors disabled:opacity-60"
          >
            {saving ? t(language, 'loading') : t(language, 'save')}
          </button>
        </form>

        {firebaseUser.email && (
          <form
            onSubmit={handlePasswordChange}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-2xs"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                {hasPasswordProvider
                  ? t(language, 'changePassword')
                  : language === 'bn'
                  ? 'অ্যাকাউন্ট পাসওয়ার্ড সেট করুন'
                  : 'Set Account Password'}
              </h2>
            </div>

            {!hasPasswordProvider && (
              <p className="text-xs text-slate-600">
                {language === 'bn'
                  ? 'আপনি গুগল দিয়ে সাইন ইন করেছেন। চাইলে ইমেইল পাসওয়ার্ড সেট করে নিতে পারেন।'
                  : 'You signed in with Google. Set a password below to also sign in with email & password.'}
              </p>
            )}

            {pwSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{pwSuccess}</span>
              </div>
            )}

            {pwError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{pwError}</span>
              </div>
            )}

            {hasPasswordProvider && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t(language, 'currentPassword')}
                </label>
                <div className="relative">
                  <input
                    type={showCurrentPw ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPw((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800"
                    aria-label="Toggle current password visibility"
                  >
                    {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t(language, 'newPassword')}
                </label>
                <div className="relative">
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800"
                    aria-label="Toggle new password visibility"
                  >
                    {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {t(language, 'confirmPassword')}
                </label>
                <input
                  type={showNewPw ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={pwBusy}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm transition-colors disabled:opacity-60"
            >
              {pwBusy ? t(language, 'loading') : t(language, 'changePassword')}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
