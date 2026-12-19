import { useMemo, useState } from 'react';
import {
  Download,
  History,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  exportLeaderboardToCsv,
  formatDateTimeLabel,
  formatSeconds,
  generateRankCardPng,
} from '../lib/utils';
import type {
  ClassHistoryRecord,
  LeaderboardEntry,
  QuizSession,
} from '../types';

type HubTab = 'live' | 'all_time' | 'history';
type SourceFilter = 'all' | 'web' | 'yt';

interface LeaderboardHistoryModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: HubTab;
  session: QuizSession | null;
  currentQuestionNo: number;
  leaderboard: LeaderboardEntry[];
  classHistory: ClassHistoryRecord[];
  isAdmin: boolean;
  onSyncNow?: () => void;
  onResetLiveSession?: () => Promise<void> | void;
  onClearAllTimeHistory?: () => Promise<void> | void;
  onStartFreshNewClass?: () => Promise<void> | void;
  onResumeHistory?: (rec: ClassHistoryRecord) => void;
  onDeleteHistory?: (id: string) => Promise<void> | void;
}

export function LeaderboardHistoryModal({
  open,
  onClose,
  initialTab = 'live',
  session,
  currentQuestionNo,
  leaderboard,
  classHistory,
  isAdmin,
  onSyncNow,
  onResetLiveSession,
  onClearAllTimeHistory,
  onStartFreshNewClass,
  onResumeHistory,
  onDeleteHistory,
}: LeaderboardHistoryModalProps) {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [busy, setBusy] = useState(false);

  const filteredLive = useMemo(() => {
    return leaderboard.filter((e) => {
      if (sourceFilter === 'web') return e.source !== 'yt_chat';
      if (sourceFilter === 'yt') return e.source === 'yt_chat' || e.source === 'mixed';
      return true;
    });
  }, [leaderboard, sourceFilter]);

  // All-Time real aggregate from live leaderboard + archived class_history topThree
  const allTimeEntries = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        points: number;
        classes: number;
        source: 'portal' | 'yt_chat' | 'mixed';
        avgResponseMs: number;
      }
    >();

    for (const entry of leaderboard) {
      const key = entry.displayName.trim().toLowerCase() || entry.userId;
      map.set(key, {
        name: entry.displayName,
        points: entry.totalPoints,
        classes: 1,
        source: entry.source || 'portal',
        avgResponseMs: entry.avgResponseMs || 0,
      });
    }

    for (const rec of classHistory) {
      for (const top of rec.topThree || []) {
        const key = top.name.trim().toLowerCase();
        if (!key) continue;
        const prev = map.get(key);
        if (prev) {
          prev.points += top.points;
          prev.classes += 1;
        } else {
          map.set(key, {
            name: top.name,
            points: top.points,
            classes: 1,
            source: 'portal',
            avgResponseMs: 0,
          });
        }
      }
    }

    return Array.from(map.values())
      .filter((e) => {
        if (sourceFilter === 'web') return e.source !== 'yt_chat';
        if (sourceFilter === 'yt') return e.source === 'yt_chat' || e.source === 'mixed';
        return true;
      })
      .sort((a, b) => b.points - a.points);
  }, [leaderboard, classHistory, sourceFilter]);

  if (!open) return null;

  const headerTitle =
    tab === 'live'
      ? 'Live Class Leaderboard'
      : tab === 'all_time'
        ? 'All-Time Champions'
        : 'Class History & Archive';

  const headerSubtitle =
    tab === 'live'
      ? `${filteredLive.length} ranked students · Real-time scores`
      : tab === 'all_time'
        ? `Aggregated across active & ${classHistory.length} archived sessions`
        : `${classHistory.length} saved classes in archive`;

  const renderRankCard = (
    rank: number,
    name: string,
    points: number,
    subtitle: string,
    source?: 'portal' | 'yt_chat' | 'mixed',
    keyId?: string
  ) => {
    const isTop1 = rank === 1;
    const isTop2 = rank === 2;
    const isTop3 = rank === 3;
    return (
      <div
        key={keyId || `${name}_${rank}`}
        className={`rounded-2xl border p-3 flex items-center justify-between gap-3 ${
          isTop1
            ? 'bg-[#1F1A10] border-[#F59E0B] cyber-gold-glow'
            : isTop2
              ? 'bg-[#132033] border-[#38BDF8]'
              : isTop3
                ? 'bg-[#1E1712] border-[#D97706]'
                : 'bg-[#111E33] border-[#1E3350]'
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
                    : 'bg-[#08111F] border border-[#1E3350] text-[#CBD5E1]'
            }`}
          >
            {isTop1 ? '👑' : isTop2 ? '🥈' : isTop3 ? '🥉' : rank}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="text-sm font-extrabold text-[#F8FAFC] truncate">{name}</p>
              {source && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold shrink-0 ${
                    source === 'yt_chat'
                      ? 'bg-[#DC2626] text-white'
                      : source === 'mixed'
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#064E3B] border border-[#10B981] text-[#34D399]'
                  }`}
                >
                  {source === 'yt_chat' ? 'YT' : source === 'mixed' ? 'Web+YT' : 'Web'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#7E93B0] tabular-nums truncate">{subtitle}</p>
          </div>
        </div>
        <span
          className={`text-sm font-black tabular-nums shrink-0 ${
            isTop1
              ? 'text-[#FBBF24]'
              : isTop2
                ? 'text-[#38BDF8]'
                : isTop3
                  ? 'text-[#FB923C]'
                  : 'text-[#F8FAFC]'
          }`}
        >
          {points} PTS
        </span>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[960] bg-[#08111F]/90 flex flex-col sm:items-center sm:justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-[90vh] sm:max-w-2xl bg-[#0D192B] sm:rounded-2xl border-0 sm:border border-[#1E3350] flex flex-col overflow-hidden text-[#F8FAFC] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[#0B1526] border-b border-[#1E3350] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1F1A10] border border-[#F59E0B] text-[#FBBF24] flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[#F8FAFC] truncate">
                {headerTitle}
              </h2>
              <p className="text-[11px] text-[#7E93B0] truncate">{headerSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onSyncNow && (
              <button
                type="button"
                onClick={onSyncNow}
                className="px-2.5 py-1.5 rounded-xl bg-[#0C2D48] border border-[#22D3EE] text-[#22D3EE] text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Sync
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-xl bg-[#132238] border border-[#1E3350] text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Tab Switcher */}
        <div className="px-4 py-2.5 bg-[#0A1322] border-b border-[#1E3350] space-y-2 shrink-0">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setTab('live')}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold border whitespace-nowrap truncate cursor-pointer ${
                tab === 'live'
                  ? 'bg-[#06B6D4] border-[#22D3EE] text-[#08111F]'
                  : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1]'
              }`}
            >
              Live Class
            </button>
            <button
              type="button"
              onClick={() => setTab('all_time')}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold border whitespace-nowrap truncate cursor-pointer ${
                tab === 'all_time'
                  ? 'bg-[#F59E0B] border-[#FBBF24] text-[#08111F]'
                  : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1]'
              }`}
            >
              All-Time
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold border whitespace-nowrap truncate cursor-pointer ${
                tab === 'history'
                  ? 'bg-[#10B981] border-[#34D399] text-[#08111F]'
                  : 'bg-[#132238] border-[#1E3350] text-[#CBD5E1]'
              }`}
            >
              History
            </button>
          </div>

          {tab !== 'history' && (
            <div className="flex items-center gap-1.5">
              {(['all', 'web', 'yt'] as SourceFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setSourceFilter(f)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border whitespace-nowrap cursor-pointer ${
                    sourceFilter === f
                      ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                      : 'bg-[#132238] border-[#1E3350] text-[#7E93B0]'
                  }`}
                >
                  {f === 'all' ? 'All' : f === 'web' ? 'Web' : 'YT'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5 bg-[#08111F]">
          {tab === 'live' &&
            (filteredLive.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2 rounded-2xl bg-[#0D192B] border border-[#1E3350]">
                <Trophy className="w-8 h-8 text-[#F59E0B] mx-auto" />
                <p className="text-sm font-extrabold text-[#F8FAFC]">
                  No rankings yet. Scores will appear here once the first live poll begins.
                </p>
              </div>
            ) : (
              filteredLive.map((e, i) =>
                renderRankCard(
                  i + 1,
                  e.displayName,
                  e.totalPoints,
                  `${e.correctCount}/${e.answeredCount} correct · Streak ${e.currentStreak} · Avg ${
                    e.avgResponseMs ? formatSeconds(e.avgResponseMs) : '--'
                  }`,
                  e.source,
                  e.userId
                )
              )
            ))}

          {tab === 'all_time' &&
            (allTimeEntries.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2 rounded-2xl bg-[#0D192B] border border-[#1E3350]">
                <Trophy className="w-8 h-8 text-[#F59E0B] mx-auto" />
                <p className="text-sm font-extrabold text-[#F8FAFC]">
                  No all-time rankings yet. Complete a live class to save champions.
                </p>
              </div>
            ) : (
              allTimeEntries.map((e, i) =>
                renderRankCard(
                  i + 1,
                  e.name,
                  e.points,
                  `${e.classes} session${e.classes === 1 ? '' : 's'}${
                    e.avgResponseMs ? ` · Avg ${formatSeconds(e.avgResponseMs)}` : ''
                  }`,
                  e.source,
                  `${e.name}_${i}`
                )
              )
            ))}

          {tab === 'history' && (
            <>
              {/* Active Session Card */}
              <div className="rounded-2xl border border-[#22D3EE] bg-[#0D192B] p-3.5 space-y-2 cyber-cyan-glow">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-lg bg-[#064E3B] border border-[#10B981] text-[#34D399] text-[10px] font-extrabold shrink-0">
                      ACTIVE
                    </span>
                    <p className="text-sm font-extrabold text-[#F8FAFC] truncate">
                      {session?.title || 'Current Live Class'}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-[#E11D48] text-white text-[10px] font-extrabold tabular-nums shrink-0">
                    Q.{currentQuestionNo}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7E93B0]">
                  <span>
                    {session?.isPollActive ? 'Poll ON' : 'Poll Standby'} · {leaderboard.length} students
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-[#0C2D48] border border-[#22D3EE] text-[#22D3EE] font-extrabold">
                    Loaded
                  </span>
                </div>
              </div>

              {classHistory.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2 rounded-2xl bg-[#0D192B] border border-[#1E3350]">
                  <History className="w-7 h-7 text-[#10B981] mx-auto" />
                  <p className="text-xs font-bold text-[#CBD5E1]">
                    No archived classes saved yet.
                  </p>
                </div>
              ) : (
                classHistory.map((rec) => (
                  <div
                    key={rec.id || rec.title}
                    className="rounded-2xl border border-[#1E3350] bg-[#111E33] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#F8FAFC] truncate">
                          {rec.title}
                        </p>
                        <p className="text-[11px] text-[#7E93B0] tabular-nums">
                          {formatDateTimeLabel(rec.savedAtIso || rec.startedAtIso)} · Q.
                          {rec.totalQuestions} · {rec.participantCount} students
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-[#132238] border border-[#1E3350] text-[10px] font-extrabold text-[#CBD5E1] shrink-0">
                        RECORDED
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[#FBBF24] font-bold truncate">
                        {rec.topThree?.[0]
                          ? `#1 ${rec.topThree[0].name} (${rec.topThree[0].points} PTS)`
                          : 'No scores recorded'}
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {onResumeHistory && (
                          <button
                            type="button"
                            onClick={() => {
                              onResumeHistory(rec);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#064E3B] border border-[#10B981] text-[#34D399] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Resume
                          </button>
                        )}
                        {isAdmin && onDeleteHistory && rec.id && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              if (!window.confirm(`Delete "${rec.title}" from Class History?`)) return;
                              setBusy(true);
                              try {
                                await onDeleteHistory(rec.id!);
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="w-7 h-7 rounded-lg bg-[#2A121D] border border-[#F43F5E] text-[#F43F5E] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>

        {/* Sticky Footer with Safe-Area Inset */}
        <div
          className="px-4 pt-3 bg-[#0B1526] border-t border-[#1E3350] space-y-2 shrink-0"
          style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
        >
          {tab === 'history' && isAdmin && onStartFreshNewClass && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm('Archive current class & start a fresh new class at Q.1?')) return;
                setBusy(true);
                try {
                  await onStartFreshNewClass();
                  onClose();
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 rounded-xl text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              style={{
                background: 'linear-gradient(90deg, #2563EB 0%, #06B6D4 50%, #7C3AED 100%)',
              }}
            >
              <Plus className="w-4 h-4" />
              Start Fresh New Class (Q1)
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportLeaderboardToCsv(leaderboard, session?.title || 'Live Class')}
              className="px-3 py-2 rounded-xl bg-[#064E3B] border border-[#10B981] hover:bg-[#047857] text-[#34D399] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => {
                const top = leaderboard[0];
                generateRankCardPng({
                  studentName: top?.displayName || 'P.K. THE ENGLISH HUB',
                  rank: top ? 1 : null,
                  points: top?.totalPoints || 0,
                  streak: top?.currentStreak || 0,
                  avgSpeedMs: top?.avgResponseMs || 0,
                  accuracyPct:
                    top && top.answeredCount > 0
                      ? Math.round((top.correctCount / top.answeredCount) * 100)
                      : 0,
                });
              }}
              className="px-3 py-2 rounded-xl bg-[#1E3A8A] border border-[#3B82F6] hover:bg-[#1D4ED8] text-[#93C5FD] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Card
            </button>

            {tab === 'live' && isAdmin && onResetLiveSession && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm('Reset live session scores and return to Q.1?')) return;
                  setBusy(true);
                  try {
                    await onResetLiveSession();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="ml-auto px-3 py-2 rounded-xl bg-[#2A121D] border border-[#F43F5E] text-[#F43F5E] text-xs font-extrabold whitespace-nowrap cursor-pointer"
              >
                New Class / Reset Live
              </button>
            )}

            {tab === 'all_time' && isAdmin && onClearAllTimeHistory && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm('Clear all archived class history records permanently?')) return;
                  setBusy(true);
                  try {
                    await onClearAllTimeHistory();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="ml-auto px-3 py-2 rounded-xl bg-[#2A121D] border border-[#F43F5E] text-[#F43F5E] text-xs font-extrabold whitespace-nowrap cursor-pointer"
              >
                Clear All-Time History
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
