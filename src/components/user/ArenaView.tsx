import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Copy,
  Check,
  Users,
  Upload,
  KeyRound,
  X,
  Search,
  Trophy,
  AlertCircle,
  CheckCircle2,
  Radio,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  Play,
  FileText,
  Hash,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  DEFAULT_HERO_IMAGE,
  DEFAULT_HERO_SLIDES,
  DEFAULT_MODE_IMAGES,
  getMatchDisplayId,
  getMatchRoomSecret,
  joinMatchAtomic,
  sanitizeExternalUrl,
  submitMatchResultScreenshot,
  subscribeMatchPlayers,
} from '../../lib/firestoreService';
import { t } from '../../lib/i18n';
import type {
  GameMode,
  HeroSlide,
  MatchPlayer,
  MatchRoomSecret,
  TournamentMatch,
  UserJoinedMatch,
} from '../../types';

interface ArenaViewProps {
  matches: TournamentMatch[];
  joinedMatches: UserJoinedMatch[];
  onGoToWallet: () => void;
}

const MODE_DEFINITIONS: Array<{
  mode: GameMode;
  titleEn: string;
  titleBn: string;
  subtitleEn: string;
  subtitleBn: string;
}> = [
  {
    mode: '1v1',
    titleEn: '1v1 Head-to-Head',
    titleBn: '১ বনাম ১ ডুয়েল',
    subtitleEn: '2 Players · Direct duel',
    subtitleBn: '২ প্লেয়ার · দ্রুত ডুয়েল',
  },
  {
    mode: '4-Player',
    titleEn: '4-Player Classic',
    titleBn: '৪-প্লেয়ার ক্লাসিক',
    subtitleEn: '4 Players · Full board',
    subtitleBn: '৪ প্লেয়ার · ক্লাসিক বোর্ড',
  },
  {
    mode: 'Team 2v2',
    titleEn: 'Team 2v2',
    titleBn: 'টিম ২ বনাম ২',
    subtitleEn: '2v2 Squad · Co-op battle',
    subtitleBn: 'টিমওয়ার্ক স্কোয়াড ম্যাচ',
  },
  {
    mode: 'Free Match',
    titleEn: 'Free Match',
    titleBn: 'ফ্রি মোড',
    subtitleEn: 'Free Entry · Daily rooms',
    subtitleBn: 'বিনা এন্ট্রি ফিতে ফ্রি ম্যাচ',
  },
  {
    mode: 'Match List',
    titleEn: 'Match List',
    titleBn: 'ম্যাচ লিস্ট',
    subtitleEn: 'Hourly All-Day Schedule',
    subtitleBn: 'সারাদিনের নির্ধারিত ম্যাচ তালিকা',
  },
  {
    mode: 'Special Match',
    titleEn: 'Special Match',
    titleBn: 'স্পেশাল ম্যাচ',
    subtitleEn: 'Big Prize Events',
    subtitleBn: 'বড় পুরস্কারের স্পেশাল টুর্নামেন্ট',
  },
];

export function ArenaView({ matches, joinedMatches, onGoToWallet }: ArenaViewProps) {
  const { settings, language } = useAuth();
  const { firebaseUser, profile, setAuthModalOpen, isVerified } = useAuth();

  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [selectedMode, setSelectedMode] = useState<GameMode | 'ALL' | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'live' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMatch, setSelectedMatch] = useState<TournamentMatch | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const heroSlides: HeroSlide[] = useMemo(() => {
    if (settings.heroSlides && settings.heroSlides.length > 0) {
      return settings.heroSlides.slice(0, 3);
    }
    return [
      {
        id: 'slide_1',
        imageUrl: settings.heroImageUrl || DEFAULT_HERO_IMAGE,
        videoUrl: '',
        title: DEFAULT_HERO_SLIDES[0].title,
      },
      ...DEFAULT_HERO_SLIDES.slice(1),
    ];
  }, [settings.heroSlides, settings.heroImageUrl]);

  useEffect(() => {
    if (activeSlideIdx >= heroSlides.length) {
      setActiveSlideIdx(0);
    }
  }, [heroSlides.length, activeSlideIdx]);

  useEffect(() => {
    if (heroSlides.length <= 1 || carouselPaused) return;
    const timer = window.setInterval(() => {
      setActiveSlideIdx((prev) => (prev + 1) % heroSlides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, carouselPaused]);

  const getModeImageSrc = (mode: GameMode): string => {
    const configured = settings.modeImages?.[mode];
    if (!failedImages[`mode_${mode}`] && configured) return configured;
    return DEFAULT_MODE_IMAGES[mode];
  };

  const joinedSet = useMemo(
    () => new Set(joinedMatches.map((j) => j.matchId)),
    [joinedMatches]
  );

  const modeCounts = useMemo(() => {
    const map: Record<GameMode, { total: number; open: number }> = {
      '1v1': { total: 0, open: 0 },
      '4-Player': { total: 0, open: 0 },
      'Team 2v2': { total: 0, open: 0 },
      'Free Match': { total: 0, open: 0 },
      'Match List': { total: 0, open: 0 },
      'Special Match': { total: 0, open: 0 },
    };
    matches.forEach((m) => {
      if (m.status === 'cancelled') return;
      const bucket = map[m.gameMode];
      if (!bucket) return;
      bucket.total += 1;
      if (m.status === 'upcoming' || m.status === 'live') {
        bucket.open += 1;
      }
    });
    return map;
  }, [matches]);

  const modeMatches = useMemo(() => {
    if (!selectedMode) return [];
    return matches
      .filter((m) => {
        if (m.status === 'cancelled') return false;
        if (selectedMode !== 'ALL' && m.gameMode !== selectedMode) return false;
        if (statusFilter !== 'all' && m.status !== statusFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const code = getMatchDisplayId(m).toLowerCase();
          if (
            !m.title.toLowerCase().includes(q) &&
            !(m.titleBn || '').toLowerCase().includes(q) &&
            !code.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  }, [matches, selectedMode, statusFilter, searchQuery]);

  const activeSlide = heroSlides[activeSlideIdx] || heroSlides[0];
  const activeSlideImg =
    !failedImages[`hero_${activeSlideIdx}`] && activeSlide?.imageUrl
      ? activeSlide.imageUrl
      : DEFAULT_HERO_SLIDES[activeSlideIdx]?.imageUrl || DEFAULT_HERO_IMAGE;
  const safeVideoUrl = sanitizeExternalUrl(activeSlide?.videoUrl);

  const selectedModeMeta =
    selectedMode && selectedMode !== 'ALL'
      ? MODE_DEFINITIONS.find((m) => m.mode === selectedMode) || null
      : null;

  return (
    <div className="space-y-6">
      {/* Clean Multi-Slide Hero Banner (No Top Copy Clutter, Click Opens Video Link if Configured) */}
      <section
        className="relative rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-xs"
        onMouseEnter={() => setCarouselPaused(true)}
        onMouseLeave={() => setCarouselPaused(false)}
      >
        <div className="relative h-[200px] sm:h-[310px] lg:h-[360px] w-full bg-slate-100">
          {safeVideoUrl ? (
            <a
              href={safeVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={activeSlide?.title || t(language, 'watchVideo')}
              className="block w-full h-full relative group"
            >
              <img
                src={activeSlideImg}
                alt={activeSlide?.title || 'Tournament highlight banner'}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedImages((prev) => ({ ...prev, [`hero_${activeSlideIdx}`]: true }))
                }
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.015]"
              />
              <div className="pointer-events-none absolute bottom-3.5 right-3.5 px-3 py-2 rounded-xl bg-slate-950/80 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md backdrop-blur-xs">
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>{t(language, 'watchVideo')}</span>
              </div>
            </a>
          ) : (
            <img
              src={activeSlideImg}
              alt={activeSlide?.title || 'Tournament highlight banner'}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [`hero_${activeSlideIdx}`]: true }))
              }
              className="w-full h-full object-cover"
            />
          )}

          {heroSlides.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setActiveSlideIdx((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)
                }
                aria-label="Previous slide"
                className="absolute left-3 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-900 flex items-center justify-center shadow-sm transition-colors z-10"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveSlideIdx((prev) => (prev + 1) % heroSlides.length)}
                aria-label="Next slide"
                className="absolute right-3 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-900 flex items-center justify-center shadow-sm transition-colors z-10"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-2 z-10 bg-white/85 backdrop-blur-xs px-2.5 py-1.5 rounded-full border border-slate-200 shadow-xs">
                {heroSlides.map((slide, idx) => (
                  <button
                    key={slide.id || idx}
                    type="button"
                    onClick={() => setActiveSlideIdx(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`h-2 rounded-full transition-all ${
                      idx === activeSlideIdx
                        ? 'w-6 bg-emerald-600'
                        : 'w-2 bg-slate-300 hover:bg-slate-400'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Mode / Model Directory OR Drill-Down All-Day Match List */}
      {selectedMode === null ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {language === 'bn' ? 'টুর্নামেন্ট মোড লিস্ট' : 'Tournament Modes'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setSelectedMode('ALL');
                setStatusFilter('all');
              }}
              className="min-h-[38px] px-3.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-emerald-700 whitespace-nowrap transition-colors"
            >
              {language === 'bn' ? 'সব ম্যাচ দেখুন' : 'All Today’s Matches'}
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
            {MODE_DEFINITIONS.map((item) => {
              const count = modeCounts[item.mode] || { total: 0, open: 0 };
              return (
                <button
                  key={item.mode}
                  type="button"
                  onClick={() => {
                    setSelectedMode(item.mode);
                    setStatusFilter('all');
                    setSearchQuery('');
                  }}
                  className="group text-left rounded-2xl overflow-hidden bg-white border border-slate-200 hover:border-emerald-600 hover:shadow-md transition-all duration-200 flex flex-col justify-between"
                >
                  <div className="relative aspect-[16/10] w-full bg-slate-100 overflow-hidden">
                    <img
                      src={getModeImageSrc(item.mode)}
                      alt={item.titleEn}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [`mode_${item.mode}`]: true }))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3.5 sm:p-4 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
                        {language === 'bn' ? item.titleBn : item.titleEn}
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-500 truncate mt-0.5">
                        {language === 'bn' ? item.subtitleBn : item.subtitleEn}
                      </div>
                      <div className="text-[11px] font-mono font-semibold text-emerald-700 mt-1.5">
                        {count.open > 0
                          ? `${count.open} ${language === 'bn' ? 'টি চলমান/আসন্ন ম্যাচ' : 'open matches'}`
                          : `${count.total} ${language === 'bn' ? 'টি ম্যাচ' : 'matches'}`}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 shrink-0" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="space-y-4">
          {/* Drill-down Mode Header + Back Button */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedMode(null)}
                className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t(language, 'backToModes')}</span>
              </button>

              {selectedModeMeta && (
                <img
                  src={getModeImageSrc(selectedModeMeta.mode)}
                  alt={selectedModeMeta.titleEn}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 hidden sm:block"
                />
              )}

              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {selectedModeMeta
                    ? language === 'bn'
                      ? selectedModeMeta.titleBn
                      : selectedModeMeta.titleEn
                    : language === 'bn'
                    ? 'সকল মোডের ম্যাচ তালিকা'
                    : 'All Tournament Matches'}
                </h2>
                <div className="text-xs text-slate-500">
                  {t(language, 'allDayMatches')} ·{' '}
                  <span className="font-mono font-semibold text-emerald-700">
                    {modeMatches.length} {language === 'bn' ? 'টি ম্যাচ' : 'matches'}
                  </span>
                </div>
              </div>
            </div>

            <div className="relative sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  language === 'bn'
                    ? 'ম্যাচ আইডি বা নাম খুঁজুন...'
                    : 'Search Match ID or title...'
                }
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Status Filter Segmented Bar */}
          <div className="grid grid-cols-4 sm:inline-grid p-1 rounded-xl bg-slate-200/75 border border-slate-200">
            {(['all', 'upcoming', 'live', 'completed'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status === 'all'
                  ? language === 'bn'
                    ? 'সব'
                    : 'All'
                  : t(language, status)}
              </button>
            ))}
          </div>

          {/* All-Day Match List */}
          {modeMatches.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2.5 shadow-2xs">
              <Trophy className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm text-slate-500">{t(language, 'noMatches')}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {modeMatches.map((match) => {
                const isJoined = joinedSet.has(match.id);
                const isFull = match.joinedCount >= match.maxSlots;
                const fillPct = Math.min(
                  100,
                  Math.round((match.joinedCount / Math.max(1, match.maxSlots)) * 100)
                );
                const matchDisplayId = getMatchDisplayId(match);

                return (
                  <article
                    key={match.id}
                    className="bg-white border border-slate-200 hover:border-emerald-500/70 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xs transition-all"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <img
                        src={getModeImageSrc(match.gameMode)}
                        alt={match.gameMode}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [`mode_${match.gameMode}`]: true,
                          }))
                        }
                        className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100"
                      />

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                          <span className="font-mono font-bold text-emerald-700 inline-flex items-center gap-1">
                            <Hash className="w-3 h-3" />
                            {matchDisplayId}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-700">{match.gameMode}</span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {new Date(match.scheduledAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              match.status === 'live'
                                ? 'text-emerald-700'
                                : match.status === 'upcoming'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {match.status === 'live' ? (
                              <Radio className="w-3 h-3" />
                            ) : match.status === 'upcoming' ? (
                              <CalendarClock className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            <span>{t(language, match.status)}</span>
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-slate-900 leading-snug">
                          {language === 'bn' && match.titleBn ? match.titleBn : match.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs pt-0.5">
                          <div>
                            <span className="text-slate-500">{t(language, 'entryFee')}: </span>
                            <strong className="font-mono text-slate-900">
                              {match.entryFee === 0 ? 'FREE' : `৳${match.entryFee}`}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500">{t(language, 'prizePool')}: </span>
                            <strong className="font-mono text-amber-600">৳{match.prizePool}</strong>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-slate-500">{t(language, 'slots')}: </span>
                            <strong className="font-mono text-slate-800">
                              {match.joinedCount}/{match.maxSlots}
                            </strong>
                            <div className="w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  isFull ? 'bg-amber-500' : 'bg-emerald-600'
                                }`}
                                style={{ width: `${fillPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 md:pl-2">
                      <button
                        type="button"
                        onClick={() => setSelectedMatch(match)}
                        className={`w-full md:w-auto min-h-[44px] px-5 py-2.5 rounded-xl font-semibold text-xs transition-colors whitespace-nowrap ${
                          isJoined
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : match.status === 'upcoming' && !isFull
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {isJoined
                          ? `${t(language, 'joined')} · ${t(language, 'roomCode')}`
                          : match.status === 'upcoming'
                          ? isFull
                            ? t(language, 'matchFull')
                            : `${t(language, 'joinMatch')}${
                                match.entryFee > 0 ? ` · ৳${match.entryFee}` : ' · FREE'
                              }`
                          : language === 'bn'
                          ? 'বিস্তারিত দেখুন'
                          : 'View Details'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {selectedMatch && (
        <MatchDetailModal
          match={matches.find((m) => m.id === selectedMatch.id) || selectedMatch}
          isJoined={joinedSet.has(selectedMatch.id)}
          onClose={() => setSelectedMatch(null)}
          onOpenAuth={() => {
            setSelectedMatch(null);
            setAuthModalOpen(true);
          }}
          onGoToWallet={() => {
            setSelectedMatch(null);
            onGoToWallet();
          }}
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

interface MatchDetailModalProps {
  match: TournamentMatch;
  isJoined: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  onGoToWallet: () => void;
  isSignedIn: boolean;
  isVerified: boolean;
  uid: string | null;
  defaultLudoUsername: string;
  totalBalance: number;
  isBanned: boolean;
}

export function MatchDetailModal({
  match,
  isJoined,
  onClose,
  onOpenAuth,
  onGoToWallet,
  isSignedIn,
  isVerified,
  uid,
  defaultLudoUsername,
  totalBalance,
  isBanned,
}: MatchDetailModalProps) {
  const { language, settings } = useAuth();
  const [players, setPlayers] = useState<MatchPlayer[]>([]);
  const [roomSecret, setRoomSecret] = useState<MatchRoomSecret | null>(null);
  const [ludoName, setLudoName] = useState(defaultLudoUsername);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const matchDisplayId = getMatchDisplayId(match);
  const activeRules =
    language === 'bn'
      ? match.rulesBn || match.rules
      : match.rules || match.rulesBn;

  const modalImage =
    !imgFailed && settings.modeImages?.[match.gameMode]
      ? settings.modeImages[match.gameMode]
      : DEFAULT_MODE_IMAGES[match.gameMode];

  useEffect(() => {
    if (!isSignedIn) return;
    const unsub = subscribeMatchPlayers(match.id, setPlayers);
    return () => unsub();
  }, [match.id, isSignedIn]);

  useEffect(() => {
    if (!isSignedIn || !isJoined) {
      setRoomSecret(null);
      return;
    }
    void getMatchRoomSecret(match.id).then(setRoomSecret).catch(() => setRoomSecret(null));
  }, [match.id, isSignedIn, isJoined, match.status]);

  const currentPlayer = useMemo(
    () => players.find((p) => p.uid === uid) || null,
    [players, uid]
  );

  const handleJoin = async () => {
    setError(null);
    setSuccessMsg(null);
    if (!isSignedIn || !uid) {
      onOpenAuth();
      return;
    }
    if (!isVerified) {
      setError(t(language, 'verifyEmailDesc'));
      return;
    }
    if (isBanned) {
      setError(t(language, 'bannedDesc'));
      return;
    }
    if (totalBalance < match.entryFee) {
      setError(
        language === 'bn'
          ? 'পর্যাপ্ত ব্যালেন্স নেই। অনুগ্রহ করে ওয়ালেটে ডিপোজিট করুন।'
          : 'Insufficient wallet balance. Please deposit funds first.'
      );
      return;
    }
    setBusy(true);
    try {
      await joinMatchAtomic(uid, match.id, ludoName);
      setSuccessMsg(
        language === 'bn'
          ? 'আপনি সফলভাবে ম্যাচে জয়েন করেছেন!'
          : 'Successfully joined the tournament!'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join match.');
    } finally {
      setBusy(false);
    }
  };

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
    if (!file || !uid) return;
    setError(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      await submitMatchResultScreenshot(match.id, uid, file);
      setSuccessMsg(
        language === 'bn'
          ? 'ফলাফলের স্ক্রিনশট জমা হয়েছে!'
          : 'Result screenshot uploaded for admin review!'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-emerald-700">{matchDisplayId}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-700">{match.gameMode}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {new Date(match.scheduledAt).toLocaleString()}
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 mt-1">
              {language === 'bn' && match.titleBn ? match.titleBn : match.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl overflow-hidden border border-slate-200 h-32 bg-slate-100">
          <img
            src={modalImage}
            alt={match.gameMode}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <div>
            <div className="text-[11px] text-slate-500">{t(language, 'entryFee')}</div>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900">
              {match.entryFee === 0 ? 'FREE' : `৳${match.entryFee}`}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t(language, 'prizePool')}</div>
            <div className="text-base font-bold font-mono tabular-nums text-amber-600">
              ৳{match.prizePool}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t(language, 'slots')}</div>
            <div className="text-base font-bold font-mono tabular-nums text-emerald-700">
              {match.joinedCount}/{match.maxSlots}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start justify-between gap-2 text-xs text-rose-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {totalBalance < match.entryFee && isSignedIn && (
              <button
                type="button"
                onClick={onGoToWallet}
                className="text-emerald-700 font-semibold underline shrink-0"
              >
                {t(language, 'deposit')}
              </button>
            )}
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Private Room Code Section (Only if joined) */}
        {isJoined && (
          <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              <span>{t(language, 'roomCode')}</span>
            </div>
            {roomSecret?.roomCode ? (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xl font-bold font-mono tracking-wider text-slate-900">
                    {roomSecret.roomCode}
                  </div>
                  {roomSecret.roomPassword && (
                    <div className="text-xs text-slate-600 font-mono mt-0.5">
                      {t(language, 'roomPassword')}: {roomSecret.roomPassword}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="min-h-[40px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? t(language, 'copied') : t(language, 'copyCode')}</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-600 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{t(language, 'roomPending')}</span>
              </p>
            )}

            {(match.status === 'live' || match.status === 'completed') && (
              <div className="pt-3 border-t border-emerald-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 font-medium">
                    {t(language, 'uploadResult')}
                  </span>
                  {currentPlayer?.resultStatus && currentPlayer.resultStatus !== 'none' && (
                    <span className="text-emerald-700 font-semibold capitalize">
                      {currentPlayer.resultStatus}
                    </span>
                  )}
                </div>

                {currentPlayer?.resultScreenshotUrl && (
                  <img
                    src={currentPlayer.resultScreenshotUrl}
                    alt="Match result screenshot"
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover rounded-lg border border-slate-200 bg-white"
                  />
                )}

                {!currentPlayer?.isWinner && (
                  <label className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-800 flex items-center justify-center gap-2 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 text-emerald-600" />
                    <span>
                      {busy
                        ? t(language, 'loading')
                        : currentPlayer?.resultScreenshotUrl
                        ? language === 'bn'
                          ? 'স্ক্রিনশট পরিবর্তন করুন'
                          : 'Replace Screenshot'
                        : t(language, 'uploadResult')}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={busy}
                      onChange={handleScreenshotUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        {/* Join Form + Mandatory Visible Match Rules Before Joining */}
        {!isJoined && match.status === 'upcoming' && match.joinedCount < match.maxSlots && (
          <div className="space-y-3.5 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-200 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <FileText className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {language === 'bn'
                    ? 'জয়েন করার আগে ম্যাচের নিয়মাবলী পড়ুন'
                    : 'Match Rules (Read Before Joining)'}
                </span>
              </div>
              <p className="text-xs text-amber-950 leading-relaxed whitespace-pre-line">
                {activeRules ||
                  (language === 'bn'
                    ? 'লুডো কিং ক্লাসিক নিয়ম মেনে খেলতে হবে। হ্যাক বা টিমিং করলে পুরস্কার বাতিল হবে।'
                    : 'Standard Ludo King Classic rules apply. No emulators, hacks, or teaming allowed.')}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t(language, 'ludoUsername')}
              </label>
              <input
                type="text"
                maxLength={40}
                value={ludoName}
                onChange={(e) => setLudoName(e.target.value)}
                placeholder="Enter exact in-game Ludo name"
                className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleJoin}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-colors disabled:opacity-60"
            >
              {busy
                ? t(language, 'loading')
                : isSignedIn
                ? `${t(language, 'joinMatch')} (${match.entryFee === 0 ? 'FREE' : `৳${match.entryFee}`})`
                : t(language, 'signIn')}
            </button>
          </div>
        )}

        {/* Match Rules (visible when already joined or match started/finished) */}
        {(isJoined || match.status !== 'upcoming' || match.joinedCount >= match.maxSlots) &&
          activeRules && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{t(language, 'matchRulesLabel')}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                {activeRules}
              </p>
            </div>
          )}

        {/* Joined Players Roster */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Users className="w-4 h-4 text-slate-500" />
            <span>
              {language === 'bn' ? 'অংশগ্রহণকারী খেলোয়াড়' : 'Joined Players'} ({match.joinedCount}/{match.maxSlots})
            </span>
          </div>
          {!isSignedIn ? (
            <p className="text-xs text-slate-500">
              {language === 'bn' ? 'খেলোয়াড় তালিকা দেখতে লগইন করুন।' : 'Sign in to view the joined roster.'}
            </p>
          ) : players.length === 0 ? (
            <p className="text-xs text-slate-500">
              {language === 'bn' ? 'এখনও কোনো খেলোয়াড় জয়েন করেনি।' : 'No players joined yet. Be the first!'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {players.map((p) => (
                <div
                  key={p.uid}
                  className="px-3.5 py-2.5 bg-slate-50 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-mono text-slate-500 mr-2">#{p.slotNumber}</span>
                    <span className="font-medium text-slate-900">{p.ludoUsername}</span>
                    <span className="text-slate-500 ml-1.5">({p.displayName})</span>
                  </div>
                  {p.isWinner && (
                    <span className="text-amber-700 font-semibold font-mono tabular-nums">
                      Winner · ৳{p.prizeAwarded}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
