import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  FileText,
  Hash,
  KeyRound,
  Swords,
  Trophy,
  Upload,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  DEFAULT_MODE_IMAGES,
  getMatchDisplayId,
  getMatchRoomSecret,
  submitMatchResultScreenshot,
  subscribeMatchPlayers,
} from '../../lib/firestoreService';
import { t } from '../../lib/i18n';
import type {
  MatchPlayer,
  MatchRoomSecret,
  TournamentMatch,
  UserJoinedMatch,
} from '../../types';
import { MatchDetailModal } from './ArenaView';

interface MyMatchesViewProps {
  matches: TournamentMatch[];
  joinedMatches: UserJoinedMatch[];
  onGoToArena: () => void;
  onGoToWallet: () => void;
}

export function MyMatchesView({
  matches,
  joinedMatches,
  onGoToArena,
  onGoToWallet,
}: MyMatchesViewProps) {
  const { firebaseUser, profile, language, setAuthModalOpen, isVerified } = useAuth();
  const [selectedMatch, setSelectedMatch] = useState<TournamentMatch | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'live' | 'completed'>('all');

  const enriched = useMemo(() => {
    const matchMap = new Map(matches.map((m) => [m.id, m]));
    return joinedMatches
      .map((j) => matchMap.get(j.matchId))
      .filter((m): m is TournamentMatch => Boolean(m));
  }, [matches, joinedMatches]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return enriched;
    return enriched.filter((m) => m.status === statusFilter);
  }, [enriched, statusFilter]);

  if (!firebaseUser) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-xs">
        <Swords className="w-10 h-10 text-emerald-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">{t(language, 'myMatches')}</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {language === 'bn'
            ? 'আপনার জয়েন করা টুর্নামেন্ট, রুম কোড এবং সম্পূর্ণ তথ্য দেখতে লগইন করুন।'
            : 'Sign in to view your joined tournaments, room codes, and complete match info.'}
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

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-slate-900">{t(language, 'myMatches')}</h1>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            ({enriched.length} {language === 'bn' ? 'টি ম্যাচ' : 'joined'})
          </span>
        </div>

        {enriched.length > 0 && (
          <div className="grid grid-cols-4 sm:inline-grid p-1 rounded-xl bg-slate-200/75 border border-slate-200">
            {(['all', 'upcoming', 'live', 'completed'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status === 'all' ? (language === 'bn' ? 'সব' : 'All') : t(language, status)}
              </button>
            ))}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3 shadow-2xs">
          <Trophy className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500">
            {enriched.length === 0
              ? language === 'bn'
                ? 'আপনি এখনও কোনো ম্যাচে জয়েন করেননি।'
                : "You haven't joined any tournaments yet."
              : t(language, 'noMatches')}
          </p>
          {enriched.length === 0 && (
            <button
              type="button"
              onClick={onGoToArena}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              {language === 'bn' ? 'টুর্নামেন্ট দেখুন' : 'Explore Arena'}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((match) => (
            <MyMatchCard
              key={match.id}
              match={match}
              uid={firebaseUser.uid}
              onOpenDetails={() => setSelectedMatch(match)}
            />
          ))}
        </div>
      )}

      {selectedMatch && (
        <MatchDetailModal
          match={matches.find((m) => m.id === selectedMatch.id) || selectedMatch}
          isJoined
          onClose={() => setSelectedMatch(null)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onGoToWallet={onGoToWallet}
          isSignedIn={Boolean(firebaseUser)}
          isVerified={isVerified}
          uid={firebaseUser?.uid || null}
          defaultLudoUsername={profile?.ludoUsername || profile?.displayName || ''}
          totalBalance={(profile?.depositBalance || 0) + (profile?.winningBalance || 0)}
          isBanned={Boolean(profile?.isBanned)}
        />
      )}
    </div>
  );
}

function MyMatchCard({
  match,
  uid,
  onOpenDetails,
}: {
  match: TournamentMatch;
  uid: string;
  onOpenDetails: () => void;
}) {
  const { settings, language } = useAuth();
  const [players, setPlayers] = useState<MatchPlayer[]>([]);
  const [roomSecret, setRoomSecret] = useState<MatchRoomSecret | null>(null);
  const [copied, setCopied] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeMatchPlayers(match.id, setPlayers);
    return () => unsub();
  }, [match.id]);

  useEffect(() => {
    void getMatchRoomSecret(match.id).then(setRoomSecret).catch(() => setRoomSecret(null));
  }, [match.id, match.status]);

  const myPlayer = useMemo(() => players.find((p) => p.uid === uid) || null, [players, uid]);
  const thumb = settings.modeImages?.[match.gameMode] || DEFAULT_MODE_IMAGES[match.gameMode];
  const matchDisplayId = getMatchDisplayId(match);
  const activeRules =
    language === 'bn'
      ? match.rulesBn || match.rules
      : match.rules || match.rulesBn;

  const handleCopyCode = async () => {
    if (!roomSecret?.roomCode) return;
    try {
      await navigator.clipboard.writeText(roomSecret.roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      await submitMatchResultScreenshot(match.id, uid, file);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <article className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xs">
      <div className="p-5 space-y-4">
        {/* Header: Match ID + Mode + Time + Status */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <img
              src={thumb}
              alt={match.gameMode}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100"
            />
            <div className="min-w-0">
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-bold text-emerald-700 inline-flex items-center gap-0.5">
                  <Hash className="w-3 h-3" />
                  {matchDisplayId}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-700">{match.gameMode}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {new Date(match.scheduledAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-1 leading-snug">
                {language === 'bn' && match.titleBn ? match.titleBn : match.title}
              </h3>
            </div>
          </div>

          <span
            className={`text-xs font-bold shrink-0 capitalize ${
              match.status === 'live'
                ? 'text-emerald-700'
                : match.status === 'completed'
                ? 'text-amber-700'
                : match.status === 'cancelled'
                ? 'text-rose-600'
                : 'text-slate-600'
            }`}
          >
            {t(language, match.status)}
          </span>
        </div>

        {/* Complete Match Information Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
          <div>
            <div className="text-[11px] text-slate-500">{t(language, 'entryFee')}</div>
            <div className="font-bold font-mono text-slate-900 mt-0.5">
              {match.entryFee === 0 ? 'FREE' : `৳${match.entryFee}`}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t(language, 'prizePool')}</div>
            <div className="font-bold font-mono text-amber-600 mt-0.5">৳{match.prizePool}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t(language, 'slots')}</div>
            <div className="font-bold font-mono text-slate-800 mt-0.5">
              {match.joinedCount}/{match.maxSlots}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">
              {language === 'bn' ? 'আপনার স্লট' : 'Your Slot'}
            </div>
            <div className="font-bold font-mono text-emerald-700 mt-0.5">
              {myPlayer ? `#${myPlayer.slotNumber}` : '—'}
            </div>
          </div>
        </div>

        {myPlayer && (
          <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 px-1">
            <span>
              {t(language, 'ludoUsername')}:{' '}
              <strong className="text-slate-900">{myPlayer.ludoUsername}</strong>
            </span>
            {myPlayer.isWinner ? (
              <span className="font-mono font-bold text-amber-700">
                🏆 {language === 'bn' ? 'জয়ী পুরস্কার:' : 'Won:'} ৳{myPlayer.prizeAwarded}
              </span>
            ) : match.winnerNames && match.winnerNames.length > 0 ? (
              <span className="text-slate-500 truncate">
                {language === 'bn' ? 'বিজয়ী: ' : 'Winner: '}
                {match.winnerNames.join(', ')}
              </span>
            ) : null}
          </div>
        )}

        {/* Inline Room Code & Password */}
        <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-800">
            <span className="flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
              {t(language, 'roomCode')}
            </span>
            {roomSecret?.roomCode && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? t(language, 'copied') : t(language, 'copyCode')}</span>
              </button>
            )}
          </div>

          {roomSecret?.roomCode ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-sm">
              <span className="font-bold text-slate-900 tracking-wider">{roomSecret.roomCode}</span>
              {roomSecret.roomPassword && (
                <span className="text-xs text-slate-700">
                  {t(language, 'roomPassword')}: <strong>{roomSecret.roomPassword}</strong>
                </span>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-600 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{t(language, 'roomPending')}</span>
            </div>
          )}
        </div>

        {/* Inline Screenshot Preview & Upload for Live / Completed */}
        {(match.status === 'live' || match.status === 'completed') && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">{t(language, 'uploadResult')}</span>
              <span className="font-semibold capitalize text-emerald-700">
                {myPlayer?.resultStatus && myPlayer.resultStatus !== 'none'
                  ? myPlayer.resultStatus
                  : language === 'bn'
                  ? 'জমা দেওয়া হয়নি'
                  : 'Not uploaded'}
              </span>
            </div>

            {uploadError && <p className="text-[11px] text-rose-600">{uploadError}</p>}

            {myPlayer?.resultScreenshotUrl && (
              <img
                src={myPlayer.resultScreenshotUrl}
                alt="Submitted screenshot"
                referrerPolicy="no-referrer"
                className="w-full h-28 object-cover rounded-lg border border-slate-200 bg-white"
              />
            )}

            {!myPlayer?.isWinner && (
              <label className="w-full min-h-[38px] px-3 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {uploading
                    ? t(language, 'loading')
                    : myPlayer?.resultScreenshotUrl
                    ? language === 'bn'
                      ? 'স্ক্রিনশট পরিবর্তন করুন'
                      : 'Replace Screenshot'
                    : t(language, 'uploadResult')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploading}
                  onChange={handleScreenshotUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>
        )}

        {/* Match Rules Toggle */}
        {activeRules && (
          <div className="text-xs">
            <button
              type="button"
              onClick={() => setShowRules((v) => !v)}
              className="font-semibold text-slate-700 hover:text-emerald-700 inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {showRules
                  ? language === 'bn'
                    ? 'ম্যাচের রুলস লুকান'
                    : 'Hide Match Rules'
                  : language === 'bn'
                  ? 'ম্যাচের রুলস দেখুন'
                  : 'View Match Rules'}
              </span>
            </button>
            {showRules && (
              <p className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 leading-relaxed whitespace-pre-line">
                {activeRules}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Card Footer */}
      <div className="flex items-center justify-between text-xs border-t border-slate-100 px-5 py-3 bg-slate-50/60">
        <span className="text-slate-500 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5" />
          <span>
            {players.length}/{match.maxSlots} {t(language, 'slots')}
          </span>
        </span>
        <button
          type="button"
          onClick={onOpenDetails}
          className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-semibold transition-colors"
        >
          {language === 'bn' ? 'সকল খেলোয়াড় ও বিস্তারিত' : 'Roster & Full Info'}
        </button>
      </div>
    </article>
  );
}
