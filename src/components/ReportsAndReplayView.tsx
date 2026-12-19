import { useState } from 'react';
import {
  Trophy,
  Share2,
  Zap,
  History,
  BarChart2,
  ArrowLeft,
  Trash2,
  RotateCcw,
  Lock,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeLabel, formatSeconds, generateRankCardPng } from '../lib/utils';
import type {
  ClassHistoryRecord,
  LeaderboardEntry,
} from '../types';
import { YouTubePlayer } from './YouTubePlayer';

interface LeaderboardSectionProps {
  leaderboard: LeaderboardEntry[];
  myRank: number | null;
  myEntry: LeaderboardEntry | null;
  onGoToLivePoll: () => void;
  onDeleteEntry?: (userId: string) => Promise<void>;
  onResetLeaderboard?: () => Promise<void>;
}

type LbTab = 'all' | 'web_fastest' | 'yt_voters';

export function LeaderboardSection({
  leaderboard,
  myRank,
  myEntry,
  onGoToLivePoll,
  onDeleteEntry,
  onResetLeaderboard,
}: LeaderboardSectionProps) {
  const { user, isAdmin } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [tab, setTab] = useState<LbTab>('all');

  const accuracy =
    myEntry && myEntry.answeredCount > 0
      ? Math.round((myEntry.correctCount / myEntry.answeredCount) * 100)
      : 0;

  const displayedList =
    tab === 'web_fastest'
      ? [...leaderboard]
          .filter((e) => e.source !== 'yt_chat' && (e.webFastestMs || e.fastestMs) > 0)
          .sort((a, b) => {
            const sa = a.webFastestMs || a.fastestMs || 999999;
            const sb = b.webFastestMs || b.fastestMs || 999999;
            if (sa !== sb) return sa - sb;
            return b.totalPoints - a.totalPoints;
          })
      : tab === 'yt_voters'
        ? [...leaderboard]
            .filter((e) => e.source === 'yt_chat' || e.source === 'mixed')
            .sort((a, b) => {
              if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
              return (a.avgResponseMs || 999999) - (b.avgResponseMs || 999999);
            })
        : leaderboard;

  const validSpeeds = leaderboard.filter((e) => e.source !== 'yt_chat' && (e.webFastestMs || e.fastestMs) > 0);
  const fastestChamp =
    validSpeeds.length > 0
      ? validSpeeds.reduce((best, cur) => {
          const cs = cur.webFastestMs || cur.fastestMs;
          const bs = best.webFastestMs || best.fastestMs;
          return cs < bs ? cur : best;
        }, validSpeeds[0])
      : null;

  return (
    <div className="w-full space-y-5 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            Live Class Leaderboard (Top 50)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time scores + Fair Web Fastest Finger First & YouTube Live Chat rankings
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              generateRankCardPng({
                studentName: user?.displayName || 'Student',
                rank: myRank,
                points: myEntry?.totalPoints ?? 0,
                streak: myEntry?.currentStreak ?? 0,
                avgSpeedMs: myEntry?.avgResponseMs ?? 0,
                accuracyPct: accuracy,
              })
            }
            className="px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            Share Rank Card (PNG)
          </button>
          <button
            type="button"
            onClick={onGoToLivePoll}
            className="px-4 py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Live Room
          </button>

          {/* STRICT OWNER-ONLY RESET LEADERBOARD */}
          {isAdmin && onResetLeaderboard && leaderboard.length > 0 && (
            <button
              type="button"
              disabled={resetting}
              onClick={async () => {
                if (!window.confirm('Reset and clear ALL entries from the Leaderboard?')) return;
                setResetting(true);
                try {
                  await onResetLeaderboard();
                } finally {
                  setResetting(false);
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RotateCcw className="w-4 h-4" />
              {resetting ? 'Clearing...' : 'Reset / Clear Entire Leaderboard'}
            </button>
          )}
        </div>
      </div>

      {/* Highlighted MY RANK Card */}
      <div className="bg-white dark:bg-[#131D31] border-2 border-[#F5B942] rounded-2xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">MY RANK</p>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            #{myRank ?? '--'}
          </p>
        </div>
        <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">TOTAL SCORE</p>
          <p className="text-2xl font-extrabold text-amber-600 dark:text-[#F5B942] tabular-nums">
            {myEntry?.totalPoints ?? 0} PTS
          </p>
        </div>
        <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">STREAK</p>
          <p className="text-2xl font-extrabold text-[#10B981] tabular-nums">
            {myEntry?.currentStreak ?? 0} 🔥
          </p>
        </div>
        <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">AVG SPEED</p>
          <p className="text-2xl font-extrabold text-sky-500 tabular-nums">
            {myEntry?.avgResponseMs ? formatSeconds(myEntry.avgResponseMs) : '--'}
          </p>
        </div>
      </div>

      {/* 3 Clean Solid Leaderboard Filter Pills */}
      <div className="grid grid-cols-3 gap-2 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer ${
            tab === 'all' ? 'bg-[#F5B942] text-[#0B1220]' : 'text-slate-700 dark:text-slate-300'
          }`}
        >
          All (Combined)
        </button>
        <button
          type="button"
          onClick={() => setTab('web_fastest')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer ${
            tab === 'web_fastest' ? 'bg-[#10B981] text-[#0B1220]' : 'text-slate-700 dark:text-slate-300'
          }`}
        >
          ⚡ Fastest Finger (Web)
        </button>
        <button
          type="button"
          onClick={() => setTab('yt_voters')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer ${
            tab === 'yt_voters' ? 'bg-[#EF4444] text-white' : 'text-slate-700 dark:text-slate-300'
          }`}
        >
          📺 YT Chat Voters
        </button>
      </div>

      {/* Top 50 Table or Clean Empty State */}
      {displayedList.length === 0 ? (
        <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-10 text-center space-y-2">
          <Trophy className="w-8 h-8 text-[#F5B942] mx-auto" />
          <p className="text-sm font-extrabold text-slate-900 dark:text-white">
            {tab === 'all'
              ? 'No rankings yet. Scores will appear here once the first live poll begins.'
              : tab === 'web_fastest'
                ? 'No Website Poll Fastest Finger timings recorded yet.'
                : 'No YouTube Live Chat poll voters recorded yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {displayedList.slice(0, 50).map((entry, idx) => {
            const rank = idx + 1;
            const isMe = entry.userId === user?.uid;
            const isYt = entry.source === 'yt_chat';
            const isTop1 = rank === 1;
            const isTop2 = rank === 2;
            const isTop3 = rank === 3;
            const fastestVal =
              tab === 'web_fastest' ? entry.webFastestMs || entry.fastestMs : entry.fastestMs;
            return (
              <div
                key={entry.userId}
                className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 ${
                  isTop1
                    ? 'bg-[#1F1A10] border-[#F59E0B] text-[#F8FAFC] cyber-gold-glow'
                    : isTop2
                      ? 'bg-[#132033] border-[#38BDF8] text-[#F8FAFC]'
                      : isTop3
                        ? 'bg-[#1E1712] border-[#D97706] text-[#F8FAFC]'
                        : isMe
                          ? 'bg-[#0C2D48] border-[#22D3EE] text-[#F8FAFC]'
                          : 'bg-white dark:bg-[#111E33] border-slate-200 dark:border-[#1E3350]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-xl text-sm font-black flex items-center justify-center shrink-0 tabular-nums ${
                      isTop1
                        ? 'bg-[#F59E0B] text-[#08111F] shadow-[0_0_12px_rgba(245,158,11,0.55)]'
                        : isTop2
                          ? 'bg-[#38BDF8] text-[#08111F] shadow-[0_0_10px_rgba(56,189,248,0.45)]'
                          : isTop3
                            ? 'bg-[#D97706] text-white shadow-[0_0_10px_rgba(217,119,6,0.45)]'
                            : 'bg-slate-100 dark:bg-[#08111F] border border-slate-200 dark:border-[#1E3350]'
                    }`}
                  >
                    {isTop1 ? '👑' : isTop2 ? '🥈' : isTop3 ? '🥉' : rank}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p
                        className={`text-sm font-extrabold truncate ${
                          isTop1 || isTop2 || isTop3 || isMe
                            ? 'text-[#F8FAFC]'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {entry.displayName} {isMe ? '(You)' : ''}
                      </p>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                          isYt
                            ? 'bg-[#E11D48] text-white'
                            : entry.source === 'mixed'
                              ? 'bg-[#7C3AED] text-white'
                              : 'bg-[#064E3B] text-[#34D399]'
                        }`}
                      >
                        {entry.source === 'mixed' ? 'Web+YT' : isYt ? 'YT' : 'Web'}
                      </span>
                    </div>
                    <p
                      className={`text-xs tabular-nums ${
                        isTop1 || isTop2 || isTop3 || isMe
                          ? 'text-[#CBD5E1]'
                          : 'text-slate-500 dark:text-[#7E93B0]'
                      }`}
                    >
                      {entry.correctCount}/{entry.answeredCount} correct · Streak {entry.currentStreak} · Best{' '}
                      {fastestVal ? formatSeconds(fastestVal) : '--'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-sm font-black tabular-nums ${
                      tab === 'web_fastest'
                        ? 'text-[#34D399]'
                        : isTop1
                          ? 'text-[#FBBF24]'
                          : isTop2
                            ? 'text-[#38BDF8]'
                            : isTop3
                              ? 'text-[#FB923C]'
                              : 'text-amber-600 dark:text-[#F5B942]'
                    }`}
                  >
                    {tab === 'web_fastest' ? formatSeconds(fastestVal || 0) : `${entry.totalPoints} PTS`}
                  </span>
                  {/* STRICT OWNER-ONLY DELETE ENTRY BUTTON */}
                  {isAdmin && onDeleteEntry && (
                    <button
                      type="button"
                      disabled={busyId === entry.userId}
                      title={`Delete ${entry.displayName} from leaderboard`}
                      onClick={async () => {
                        if (!window.confirm(`Remove ${entry.displayName} from the Leaderboard?`)) return;
                        setBusyId(entry.userId);
                        try {
                          await onDeleteEntry(entry.userId);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="w-8 h-8 rounded-lg bg-[#2A121D] border border-[#F43F5E] text-[#F43F5E] flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {fastestChamp && (
        <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Zap className="w-5 h-5 text-[#F5B942]" />
            <div>
              <p className="text-xs font-bold text-amber-600 dark:text-[#F5B942]">
                Fastest Finger Champion (Web Poll)
              </p>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">{fastestChamp.displayName}</p>
            </div>
          </div>
          <span className="text-sm font-extrabold text-[#10B981] tabular-nums">
            {formatSeconds(fastestChamp.webFastestMs || fastestChamp.fastestMs)}
          </span>
        </div>
      )}
    </div>
  );
}

interface ReportsSectionProps {
  myEntry: LeaderboardEntry | null;
  myRank: number | null;
  classHistory: ClassHistoryRecord[];
  onResumeLive: () => void;
  onWatchRecorded: (record: ClassHistoryRecord) => void;
}

export function ReportsSection({
  myEntry,
  myRank,
  classHistory,
  onResumeLive,
  onWatchRecorded,
}: ReportsSectionProps) {
  const accuracy =
    myEntry && myEntry.answeredCount > 0
      ? Math.round((myEntry.correctCount / myEntry.answeredCount) * 100)
      : 0;

  return (
    <div className="w-full space-y-6 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-[#F5B942]" />
            My Quiz Reports & Saved Class Archive
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Personal accuracy analytics and permanent archive of completed classes
          </p>
        </div>
        <button
          type="button"
          onClick={onResumeLive}
          className="px-4 py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold cursor-pointer"
        >
          Go to Live Room
        </button>
      </div>

      {/* Personal Performance KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Attempted</p>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
            {myEntry?.answeredCount ?? 0}
          </p>
        </div>
        <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Accuracy</p>
          <p className="text-2xl font-extrabold text-[#10B981] tabular-nums mt-1">{accuracy}%</p>
        </div>
        <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Best Streak</p>
          <p className="text-2xl font-extrabold text-[#F5B942] tabular-nums mt-1">
            {myEntry?.bestStreak ?? 0} 🔥
          </p>
        </div>
        <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Current Rank</p>
          <p className="text-2xl font-extrabold text-sky-500 tabular-nums mt-1">#{myRank ?? '--'}</p>
        </div>
      </div>

      {/* Saved Class History */}
      <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <History className="w-4 h-4 text-[#F5B942]" />
          Permanent Class & Leaderboard Archive
        </h2>
        {classHistory.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No archived classes saved yet. Once the Owner ends and saves a live class, results appear here permanently.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {classHistory.map((item, idx) => (
              <div
                key={item.id || idx}
                className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{item.title}</p>
                  <span className="text-xs font-extrabold text-[#10B981] tabular-nums shrink-0">
                    {item.participantCount} students
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatDateTimeLabel(item.savedAtIso || item.startedAtIso)} · {item.totalQuestions} Questions
                  {item.topThree?.[0] ? ` · Winner: ${item.topThree[0].name} (${item.topThree[0].points} PTS)` : ''}
                </p>
                {item.videoId && (
                  <button
                    type="button"
                    onClick={() => onWatchRecorded(item)}
                    className="px-3 py-1.5 rounded-lg bg-[#F5B942] text-[#0B1220] text-xs font-extrabold cursor-pointer"
                  >
                    Watch Recorded Class
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface RecordedClassViewerProps {
  record: ClassHistoryRecord;
  onBack: () => void;
}

/**
 * STRICT RECORDED CLASS MODE:
 * Completely hides and disables ALL Polls, Timers, A/B/C/D buttons, and interactive voting.
 * Shows ONLY clean YouTube video player, title, description/notes, and optional final leaderboard snapshot.
 */
export function RecordedClassViewer({ record, onBack }: RecordedClassViewerProps) {
  const [showSnapshot, setShowSnapshot] = useState(false);

  return (
    <div className="w-full space-y-4 pb-20 lg:pb-8">
      <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to History
          </button>
          <span className="px-2.5 py-1 rounded-lg bg-[#0B1220] border border-[#F5B942] text-[#F5B942] text-[10px] font-extrabold shrink-0">
            RECORDED ARCHIVE
          </span>
          <h1 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
            {record.title}
          </h1>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
          <Lock className="w-3.5 h-3.5 text-[#F5B942]" />
          Polls Disabled (Recorded Class)
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl overflow-hidden">
          <YouTubePlayer videoId={record.videoId} title={record.title} />
          <div className="p-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                {record.title}
              </h2>
              {record.videoId && (
                <a
                  href={`https://www.youtube.com/watch?v=${record.videoId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-[#EF4444] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  Watch on YouTube
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Recorded on {formatDateTimeLabel(record.savedAtIso || record.startedAtIso)} ·{' '}
              {record.totalQuestions} Questions Conducted · {record.participantCount} Participants
            </p>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4">
          <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Class Notes & Description
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
              {record.description || 'Recorded revision class from P.K. THE ENGLISH HUB.'}
            </p>
          </div>

          {record.topThree && record.topThree.length > 0 && (
            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
              <button
                type="button"
                onClick={() => setShowSnapshot((s) => !s)}
                className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-extrabold text-amber-600 dark:text-[#F5B942] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
                {showSnapshot ? 'Hide Final Leaderboard Snapshot' : 'View Saved Leaderboard Snapshot'}
              </button>

              {showSnapshot && (
                <div className="space-y-2 pt-1">
                  {record.topThree.map((winner, idx) => (
                    <div
                      key={`${winner.name}_${idx}`}
                      className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-bold">
                        {idx === 0 ? '👑' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`} {winner.name}
                      </span>
                      <span className="font-extrabold text-[#F5B942] tabular-nums">
                        {winner.points} PTS
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
