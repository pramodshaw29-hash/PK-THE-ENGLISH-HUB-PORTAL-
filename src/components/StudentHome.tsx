import { useState } from 'react';
import {
  Play,
  Radio,
  History,
  ExternalLink,
  Trophy,
  Users,
  Edit3,
  Trash2,
  X,
  Film,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  BRAND_EMBLEM_URL,
  FALLBACK_THUMBNAIL_URL,
  type AppSection,
  type ChannelConfig,
  type ClassHistoryRecord,
  type LeaderboardEntry,
  type QuizSession,
} from '../types';
import {
  extractVideoId,
  formatDateTimeLabel,
  formatSeconds,
  getYouTubeThumbnailUrl,
} from '../lib/utils';

interface StudentHomeProps {
  section: Extract<AppSection, 'dashboard' | 'history'>;
  channel: ChannelConfig;
  session: QuizSession | null;
  leaderboard: LeaderboardEntry[];
  classHistory: ClassHistoryRecord[];
  searchQuery: string;
  onEnterLiveRoom: () => void;
  onOpenRecordedClass: (record: ClassHistoryRecord) => void;
  onOpenHistory: () => void;
  onOpenLeaderboard: () => void;
  onOpenAdmin: () => void;
  onEditHistoryRecord?: (id: string, patch: Partial<ClassHistoryRecord>) => Promise<void>;
  onDeleteHistoryRecord?: (id: string) => Promise<void>;
}

export function StudentHome({
  section,
  channel,
  session,
  leaderboard,
  classHistory,
  searchQuery,
  onEnterLiveRoom,
  onOpenRecordedClass,
  onOpenHistory,
  onOpenLeaderboard,
  onOpenAdmin,
  onEditHistoryRecord,
  onDeleteHistoryRecord,
}: StudentHomeProps) {
  const { isAdmin } = useAuth();
  const [editingItem, setEditingItem] = useState<ClassHistoryRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editVideoUrl, setEditVideoUrl] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const q = searchQuery.trim().toLowerCase();
  const filteredHistory = q
    ? classHistory.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.description || '').toLowerCase().includes(q)
      )
    : classHistory;

  const isLiveNow = session?.sessionStatus === 'live';
  const isScheduled = session?.sessionStatus === 'scheduled';
  const activeCount = Math.max(leaderboard.length, session?.counts?.total || 0);
  const topFive = leaderboard.slice(0, 5);

  const openEditModal = (item: ClassHistoryRecord) => {
    setEditingItem(item);
    setEditTitle(item.title || '');
    setEditVideoUrl(item.videoId ? `https://www.youtube.com/watch?v=${item.videoId}` : '');
    setEditDesc(item.description || '');
  };

  const handleSaveEdit = async () => {
    if (!editingItem?.id || !onEditHistoryRecord) return;
    setSavingEdit(true);
    try {
      const nextVid = extractVideoId(editVideoUrl);
      await onEditHistoryRecord(editingItem.id, {
        title: editTitle.trim() || editingItem.title,
        videoId: nextVid,
        thumbnailUrl: nextVid ? getYouTubeThumbnailUrl(nextVid) : '',
        description: editDesc.trim(),
      });
      setEditingItem(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const renderHistoryGrid = (items: ClassHistoryRecord[]) => {
    if (items.length === 0) {
      return (
        <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-8 text-center space-y-2">
          <Film className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
            No Live Class History Yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Saved live & recorded classes will appear here automatically once a live session is conducted and saved.
          </p>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item, idx) => {
          const thumb =
            item.thumbnailUrl ||
            (item.videoId ? getYouTubeThumbnailUrl(item.videoId) : '') ||
            FALLBACK_THUMBNAIL_URL;
          const isRecorded = item.status !== 'live';

          return (
            <div
              key={item.id || `hist_${idx}`}
              className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="relative aspect-video bg-[#0B1220]">
                  <img
                    src={thumb}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = FALLBACK_THUMBNAIL_URL;
                    }}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-extrabold ${
                      isRecorded
                        ? 'bg-[#0B1220] text-[#F5B942] border border-[#F5B942]'
                        : 'bg-[#EF4444] text-white'
                    }`}
                  >
                    {isRecorded ? 'RECORDED' : 'LIVE'}
                  </span>
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-[#0B1220] text-white text-[10px] font-bold tabular-nums">
                    {item.participantCount} Students
                  </span>
                </div>

                <div className="p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {formatDateTimeLabel(item.savedAtIso || item.startedAtIso)}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="px-4 pb-4 space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    isRecorded ? onOpenRecordedClass(item) : onEnterLiveRoom()
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {isRecorded ? 'Watch Recorded Class' : 'Join Live Session'}
                </button>

                {/* STRICT OWNER-ONLY EDIT / DELETE CONTROLS */}
                {isAdmin && item.id && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="py-1.5 rounded-lg bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3 text-[#F5B942]" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          item.id &&
                          onDeleteHistoryRecord &&
                          window.confirm(`Delete "${item.title}" from Class History?`)
                        ) {
                          onDeleteHistoryRecord(item.id);
                        }
                      }}
                      className="py-1.5 rounded-lg bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-[11px] font-bold text-[#F43F5E] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  if (section === 'history') {
    return (
      <div className="w-full space-y-6 pb-20 lg:pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-5 h-5 text-[#F5B942]" />
              Live Class History & Saved Recordings
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Watch saved recorded sessions cleanly without polls or timers · {filteredHistory.length} saved class(es)
            </p>
          </div>
          {isLiveNow && (
            <button
              type="button"
              onClick={onEnterLiveRoom}
              className="px-4 py-2.5 rounded-xl bg-[#EF4444] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              Join Active Live Class
            </button>
          )}
        </div>

        {renderHistoryGrid(filteredHistory)}

        {editingItem && (
          <div className="fixed inset-0 z-50 bg-[#070C16]/85 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">Edit Class History Entry</h3>
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#0B1220] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-400">Session Title</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-400">YouTube Video URL / ID</label>
                <input
                  type="text"
                  value={editVideoUrl}
                  onChange={(e) => setEditVideoUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-400">Class Notes / Description</label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                />
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveEdit}
                className="w-full py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs cursor-pointer"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 pb-20 lg:pb-6">
      {/* Full-Width Hero Live Banner (Reflects real active session state only) */}
      <section className="w-full bg-[#131D31] border-2 border-[#F5B942] rounded-3xl p-5 sm:p-7 text-white relative overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {isLiveNow ? (
                <span className="px-3 py-1 rounded-lg bg-[#EF4444] text-white text-xs font-extrabold inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  LIVE NOW
                </span>
              ) : isScheduled ? (
                <span className="px-3 py-1 rounded-lg bg-[#F5B942] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" />
                  SCHEDULED · WAITING ROOM
                </span>
              ) : (
                <span className="px-3 py-1 rounded-lg bg-[#1A2740] border border-[#253553] text-[#F5B942] text-xs font-extrabold inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" />
                  PORTAL STANDBY
                </span>
              )}
              <span className="text-xs font-bold text-slate-300 inline-flex items-center gap-1.5 tabular-nums">
                <Users className="w-3.5 h-3.5 text-[#10B981]" />
                {activeCount} Active Ranked Students
              </span>
              {session && (
                <span className="text-xs font-extrabold text-[#F5B942] tabular-nums">
                  +{session.pointsPerQuestion || 50} PTS / Question
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-3xl font-extrabold leading-tight text-balance">
              {isLiveNow || isScheduled
                ? session?.title || 'P.K. THE ENGLISH HUB — Live MCQ Poll'
                : 'P.K. THE ENGLISH HUB POLL — Live MCQ Class Portal'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              {isLiveNow
                ? session?.scheduleText ||
                  'Join the live stream now, participate in Portal & YouTube Live Chat, and answer real-time polls!'
                : isScheduled
                  ? `${session?.scheduleText ? `${session.scheduleText} · ` : ''}Waiting room & Portal Live Chat are open! Class switches to LIVE automatically when P.K. Sir starts streaming.`
                  : 'No live class is running right now. Check saved recordings in Live Class History or wait for P.K. Sir to launch the next live session.'}
            </p>
          </div>

          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3">
            {isLiveNow ? (
              <button
                type="button"
                onClick={onEnterLiveRoom}
                className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] font-extrabold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                JOIN LIVE QUIZ & STREAM NOW
              </button>
            ) : isScheduled ? (
              <button
                type="button"
                onClick={onEnterLiveRoom}
                className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-[#10B981] hover:bg-emerald-400 text-[#0B1220] font-extrabold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                JOIN WAITING ROOM & LIVE CHAT
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenHistory}
                className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] font-extrabold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg cursor-pointer"
              >
                <History className="w-4 h-4" />
                Browse Live Class History
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#1A2740] hover:bg-[#253553] border border-[#253553] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#F5B942]" />
                Open Owner Panel & Smartboard
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Multi-Column Portal Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left/Center Main Content (8 cols on xl) */}
        <div className="xl:col-span-8 space-y-6">
          {/* Official Channel Info Strip */}
          <section className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <img
                src={channel.avatarUrl || BRAND_EMBLEM_URL}
                alt={channel.channelTitle}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = BRAND_EMBLEM_URL;
                }}
                className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-[#253553] shrink-0"
              />
              <div className="min-w-0 space-y-1">
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                  {channel.channelTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {channel.subscriberCount || 'Free Live Quiz Portal'} · {channel.channelHandle || '@pktheenglishhub'}
                </p>
              </div>
            </div>
            {channel.channelUrl && (
              <a
                href={channel.channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white text-xs font-extrabold inline-flex items-center gap-2 shrink-0"
              >
                Subscribe on YouTube
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </section>

          {/* Saved Live Class History */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-[#F5B942]" />
                Recent Live Class History
              </h2>
              <button
                type="button"
                onClick={onOpenHistory}
                className="text-xs font-bold text-amber-600 dark:text-[#F5B942] hover:underline cursor-pointer"
              >
                View All ({filteredHistory.length})
              </button>
            </div>

            {renderHistoryGrid(filteredHistory.slice(0, 6))}
          </section>
        </div>

        {/* Right Rail: Real Leaderboard Only (Zero Fake Students!) */}
        <aside className="xl:col-span-4 space-y-6">
          <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#F5B942]" />
                Today's Top 5 Toppers
              </h2>
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className="text-xs font-bold text-amber-600 dark:text-[#F5B942] hover:underline cursor-pointer"
              >
                View Top 50
              </button>
            </div>

            {topFive.length === 0 ? (
              <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                No rankings yet. Scores will appear here once the first live poll begins.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#253553]">
                {topFive.map((entry, idx) => (
                  <div key={entry.userId} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums ${
                          idx === 0
                            ? 'bg-[#F5B942] text-[#0B1220]'
                            : idx === 1
                              ? 'bg-slate-300 text-[#0B1220]'
                              : idx === 2
                                ? 'bg-amber-700 text-white'
                                : 'bg-slate-100 dark:bg-[#0B1220] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {entry.displayName}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {entry.fastestMs ? `${formatSeconds(entry.fastestMs)} fastest` : '--'}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-amber-600 dark:text-[#F5B942] tabular-nums shrink-0">
                      {entry.totalPoints} PTS
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Owner Edit History Modal (if opened from Dashboard) */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-[#070C16]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Edit Class History Entry</h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#0B1220] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-400">Session Title</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-400">YouTube Video URL / ID</label>
              <input
                type="text"
                value={editVideoUrl}
                onChange={(e) => setEditVideoUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-400">Class Notes / Description</label>
              <textarea
                rows={3}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
              />
            </div>
            <button
              type="button"
              disabled={savingEdit}
              onClick={handleSaveEdit}
              className="w-full py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs cursor-pointer"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
