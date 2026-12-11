import React, { useEffect, useState } from 'react';
import {
  Plus,
  KeyRound,
  Trophy,
  XCircle,
  Edit3,
  X,
  Users,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  adminCancelMatchWithRefunds,
  adminCreateMatch,
  adminDeclareWinnersAtomic,
  adminPublishRoomCode,
  adminUpdateMatch,
  ALL_GAME_MODES,
  generateMatchCode,
  getMatchDisplayId,
  getMatchRoomSecret,
  subscribeMatchPlayers,
} from '../../lib/firestoreService';
import type { GameMode, MatchPlayer, TournamentMatch } from '../../types';

interface AdminMatchesProps {
  matches: TournamentMatch[];
}

const MODE_LABELS: Record<GameMode, string> = {
  '1v1': '1v1 (২ প্লেয়ার)',
  '4-Player': '4-Player (৪ প্লেয়ার)',
  'Team 2v2': 'Team 2v2 (টিম ২ বনাম ২)',
  'Free Match': 'Free Match (ফ্রি মোড)',
  'Match List': 'Match List (ম্যাচ লিস্ট)',
  'Special Match': 'Special Match (স্পেশাল ম্যাচ)',
};

export function AdminMatches({ matches }: AdminMatchesProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editingMatch, setEditingMatch] = useState<TournamentMatch | null>(null);
  const [inspectMatch, setInspectMatch] = useState<TournamentMatch | null>(null);
  const [roomModalMatch, setRoomModalMatch] = useState<TournamentMatch | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Tournament Matches</h1>
          <p className="text-xs text-slate-500">
            Create brackets with unique Match IDs, custom modes, per-match rules, and room codes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingMatch(null);
            setCreateOpen(true);
          }}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shrink-0 shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Create Match</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Match ID & Title</th>
                <th className="py-3 px-4 font-semibold">Mode</th>
                <th className="py-3 px-4 font-semibold text-right">Entry</th>
                <th className="py-3 px-4 font-semibold text-right">Prize</th>
                <th className="py-3 px-4 font-semibold text-right">Slots</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matches.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No tournaments created yet. Click &quot;Create Match&quot; to launch your first bracket.
                  </td>
                </tr>
              ) : (
                matches.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-emerald-700">
                          {getMatchDisplayId(m)}
                        </span>
                        <span className="font-semibold text-slate-900">{m.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {new Date(m.scheduledAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-medium">{m.gameMode}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {m.entryFee === 0 ? 'FREE' : `৳${m.entryFee}`}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-600 font-semibold">
                      ৳{m.prizePool}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {m.joinedCount}/{m.maxSlots}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold capitalize ${
                          m.status === 'live'
                            ? 'text-emerald-700'
                            : m.status === 'upcoming'
                            ? 'text-amber-700'
                            : m.status === 'cancelled'
                            ? 'text-rose-600'
                            : 'text-slate-500'
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRoomModalMatch(m)}
                          title="Room Code"
                          className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-emerald-700 border border-slate-200"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectMatch(m)}
                          title="Players & Declare Winners"
                          className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-amber-600 border border-slate-200"
                        >
                          <Trophy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMatch(m);
                            setCreateOpen(true);
                          }}
                          title="Edit Match"
                          className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {(m.status === 'upcoming' || m.status === 'live') && (
                          <button
                            type="button"
                            onClick={() => {
                              void adminCancelMatchWithRefunds(m);
                            }}
                            title="Cancel & Refund"
                            className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {createOpen && (
        <MatchFormModal
          initial={editingMatch}
          onClose={() => setCreateOpen(false)}
        />
      )}

      {roomModalMatch && (
        <RoomCodeModal
          match={roomModalMatch}
          onClose={() => setRoomModalMatch(null)}
        />
      )}

      {inspectMatch && (
        <PlayersWinnersModal
          match={inspectMatch}
          onClose={() => setInspectMatch(null)}
        />
      )}
    </div>
  );
}

function MatchFormModal({
  initial,
  onClose,
}: {
  initial: TournamentMatch | null;
  onClose: () => void;
}) {
  const [matchCode, setMatchCode] = useState(
    initial ? getMatchDisplayId(initial) : generateMatchCode()
  );
  const [title, setTitle] = useState(initial?.title || '');
  const [titleBn, setTitleBn] = useState(initial?.titleBn || '');
  const [gameMode, setGameMode] = useState<GameMode>(initial?.gameMode || '4-Player');
  const [entryFee, setEntryFee] = useState(String(initial?.entryFee ?? 50));
  const [prizePool, setPrizePool] = useState(String(initial?.prizePool ?? 180));
  const [maxSlots, setMaxSlots] = useState(String(initial?.maxSlots ?? 4));
  const [scheduledAt, setScheduledAt] = useState(
    initial?.scheduledAt
      ? initial.scheduledAt.slice(0, 16)
      : new Date(Date.now() + 3600_000).toISOString().slice(0, 16)
  );
  const [rules, setRules] = useState(
    initial?.rules ||
      '1. Standard Ludo King Classic rules apply.\n2. No emulators, hacks, or teaming allowed.\n3. Upload clear victory screenshot immediately after match finishes.'
  );
  const [rulesBn, setRulesBn] = useState(
    initial?.rulesBn ||
      '১. লুডো কিং ক্লাসিক নিয়ম মেনে খেলতে হবে।\n২. কোনো হ্যাক, এমুলেটর বা টিমিং গ্রহণযোগ্য নয়।\n৩. ম্যাচ শেষে অবশ্যই বিজয়ের স্ক্রিনশট জমা দিতে হবে।'
  );
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState(false);

  const handleModeChange = (nextMode: GameMode) => {
    setGameMode(nextMode);
    if (!initial) {
      if (nextMode === '1v1') setMaxSlots('2');
      else if (nextMode === 'Free Match') {
        setEntryFee('0');
        setMaxSlots('4');
      } else if (nextMode === '4-Player' || nextMode === 'Team 2v2') {
        setMaxSlots('4');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const isoDate = new Date(scheduledAt).toISOString();
      if (initial) {
        await adminUpdateMatch(initial.id, {
          matchCode,
          title,
          titleBn,
          gameMode,
          entryFee: Number(entryFee),
          prizePool: Number(prizePool),
          maxSlots: Number(maxSlots),
          scheduledAt: isoDate,
          rules,
          rulesBn,
        });
      } else {
        await adminCreateMatch({
          matchCode,
          title,
          titleBn,
          gameMode,
          entryFee: Number(entryFee),
          prizePool: Number(prizePool),
          maxSlots: Number(maxSlots),
          scheduledAt: isoDate,
          rules,
          rulesBn,
          roomCode,
        });
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {initial ? 'Edit Tournament' : 'Create Tournament'}
          </h2>
          <button type="button" onClick={onClose} className="p-2 text-slate-500 hover:text-slate-900">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-700 font-medium mb-1">Match ID</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={matchCode}
                  onChange={(e) => setMatchCode(e.target.value.toUpperCase())}
                  placeholder="LM-1024"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold text-emerald-700 focus:outline-none focus:bg-white focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setMatchCode(generateMatchCode())}
                  title="Generate New Match ID"
                  className="h-10 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div>
              <label className="block text-slate-700 font-medium mb-1">Title (English)</label>
              <input
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Evening Pro 4-Player"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-medium mb-1">Title (Bengali)</label>
              <input
                type="text"
                maxLength={100}
                value={titleBn}
                onChange={(e) => setTitleBn(e.target.value)}
                placeholder="সন্ধ্যার প্রো ম্যাচ"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-slate-700 font-medium mb-1">Mode</label>
              <select
                value={gameMode}
                onChange={(e) => handleModeChange(e.target.value as GameMode)}
                className="w-full h-10 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
              >
                {ALL_GAME_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-700 font-medium mb-1">Entry Fee (৳)</label>
              <input
                type="number"
                required
                min={0}
                value={entryFee}
                onChange={(e) => setEntryFee(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-medium mb-1">Prize Pool (৳)</label>
              <input
                type="number"
                required
                min={0}
                value={prizePool}
                onChange={(e) => setPrizePool(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-medium mb-1">Max Slots</label>
              <input
                type="number"
                required
                min={2}
                max={100}
                value={maxSlots}
                onChange={(e) => setMaxSlots(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 font-medium mb-1">Scheduled Time</label>
              <input
                type="datetime-local"
                required
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
              />
            </div>
            {!initial && (
              <div>
                <label className="block text-slate-700 font-medium mb-1">Initial Room Code (Optional)</label>
                <input
                  type="text"
                  maxLength={40}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value)}
                  placeholder="Leave blank to add later"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 font-medium mb-1">
                Match Rules (English)
              </label>
              <textarea
                rows={4}
                maxLength={1000}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                placeholder="Write all match rules players must read before joining..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-medium mb-1">
                Match Rules (বাংলা)
              </label>
              <textarea
                rows={4}
                maxLength={1000}
                value={rulesBn}
                onChange={(e) => setRulesBn(e.target.value)}
                placeholder="ম্যাচের সকল রুলস বাংলায় লিখুন..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {busy ? 'Saving...' : initial ? 'Save Changes' : 'Create Match'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RoomCodeModal({
  match,
  onClose,
}: {
  match: TournamentMatch;
  onClose: () => void;
}) {
  const [roomCode, setRoomCode] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [players, setPlayers] = useState<MatchPlayer[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getMatchRoomSecret(match.id).then((secret) => {
      if (secret) {
        setRoomCode(secret.roomCode || '');
        setRoomPassword(secret.roomPassword || '');
      }
    });
    const unsub = subscribeMatchPlayers(match.id, setPlayers);
    return () => unsub();
  }, [match.id]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminPublishRoomCode(match, roomCode, roomPassword, players);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono font-bold text-emerald-700">
              {getMatchDisplayId(match)}
            </div>
            <h2 className="text-base font-bold text-slate-900">Publish Room Code</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:text-slate-900">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-slate-600">
          Publishing will set match status to <span className="text-emerald-700 font-semibold">Live</span> and notify all {players.length} joined players.
        </p>
        <form onSubmit={handlePublish} className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-700 font-medium mb-1">Room Code</label>
            <input
              type="text"
              required
              maxLength={40}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value)}
              placeholder="e.g. 84920145"
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-slate-700 font-medium mb-1">Room Password (Optional)</label>
            <input
              type="text"
              maxLength={40}
              value={roomPassword}
              onChange={(e) => setRoomPassword(e.target.value)}
              placeholder="Optional"
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
          >
            {busy ? 'Publishing...' : 'Publish & Notify Players'}
          </button>
        </form>
      </div>
    </div>
  );
}

function PlayersWinnersModal({
  match,
  onClose,
}: {
  match: TournamentMatch;
  onClose: () => void;
}) {
  const [players, setPlayers] = useState<MatchPlayer[]>([]);
  const [payouts, setPayouts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeMatchPlayers(match.id, (list) => {
      setPlayers(list);
    });
    return () => unsub();
  }, [match.id]);

  const handleDeclare = async () => {
    setError(null);
    const list = players
      .map((p) => ({
        uid: p.uid,
        displayName: p.displayName,
        prize: Number(payouts[p.uid] || 0),
      }))
      .filter((p) => p.prize > 0);

    if (list.length === 0) {
      setError('Enter a prize amount for at least one winning player.');
      return;
    }

    setBusy(true);
    try {
      await adminDeclareWinnersAtomic(match, list);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to declare winners.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600" />
              <span>
                [{getMatchDisplayId(match)}] {match.title} — Players & Winners
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-mono">
              Total Prize Pool: ৳{match.prizePool}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:text-slate-900">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        {players.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No players joined yet.</p>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {players.map((p) => (
              <div
                key={p.uid}
                className="p-3.5 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-900">
                    #{p.slotNumber} · {p.ludoUsername}{' '}
                    <span className="text-slate-500 font-normal">({p.displayName})</span>
                  </div>
                  {p.resultScreenshotUrl ? (
                    <a
                      href={p.resultScreenshotUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-emerald-700 hover:underline font-medium"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>View Result Screenshot ({p.resultStatus})</span>
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-500">No screenshot uploaded</span>
                  )}
                </div>

                {match.status === 'completed' ? (
                  <div className="text-xs font-mono">
                    {p.isWinner ? (
                      <span className="text-amber-700 font-bold">Won ৳{p.prizeAwarded}</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      placeholder="Prize ৳"
                      value={payouts[p.uid] || ''}
                      onChange={(e) =>
                        setPayouts((prev) => ({ ...prev, [p.uid]: e.target.value }))
                      }
                      className="w-28 h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPayouts((prev) => ({ ...prev, [p.uid]: String(match.prizePool) }))
                      }
                      className="px-2.5 h-9 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-semibold hover:bg-amber-100"
                    >
                      Full Prize
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {match.status !== 'completed' && match.status !== 'cancelled' && players.length > 0 && (
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
            >
              Close
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDeclare}
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
            >
              {busy ? 'Crediting Prizes...' : 'Declare Winner(s) & Credit Winning Balance'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
