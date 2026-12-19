import { useEffect, useState } from 'react';
import {
  Search,
  Bell,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  ShieldCheck,
  LogOut,
  Menu,
  Flame,
  LogIn,
  Clock,
  Youtube,
  X,
  Check,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BRAND_EMBLEM_URL, type LeaderboardEntry, type QuizSession } from '../types';

interface TopHeaderProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  muted: boolean;
  onToggleMuted: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  myRank: number | null;
  myEntry: LeaderboardEntry | null;
  session: QuizSession | null;
  onOpenAdmin: () => void;
  onToggleMobileMenu: () => void;
}

export function TopHeader({
  darkMode,
  onToggleDarkMode,
  muted,
  onToggleMuted,
  searchQuery,
  onSearchChange,
  myRank,
  myEntry,
  session,
  onOpenAdmin,
  onToggleMobileMenu,
}: TopHeaderProps) {
  const { user, isAdmin, isPreviewMode, myYtHandle, updateYtHandle, signInWithGmail, logout } =
    useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [handleInput, setHandleInput] = useState(myYtHandle);
  const [savingHandle, setSavingHandle] = useState(false);
  const [handleSaved, setHandleSaved] = useState(false);

  useEffect(() => {
    setHandleInput(myYtHandle);
  }, [myYtHandle]);

  const isLiveNow = session?.sessionStatus === 'live';
  const isScheduled = session?.sessionStatus === 'scheduled';

  const handleSaveProfileYt = async () => {
    setSavingHandle(true);
    setHandleSaved(false);
    try {
      await updateYtHandle(handleInput);
      setHandleSaved(true);
      window.setTimeout(() => setHandleSaved(false), 2000);
    } finally {
      setSavingHandle(false);
    }
  };

  return (
    <header
      className="sticky top-0 z-40 w-full bg-white dark:bg-[#0B1526] border-b border-slate-200 dark:border-[#1E3350] px-3 sm:px-6 pb-2.5"
      style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
    >
      <div className="w-full flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Mobile Menu + Brand Crest */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Open navigation menu"
            className="lg:hidden w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#0C2D48] border border-slate-200 dark:border-[#22D3EE]/50 flex items-center justify-center text-sky-600 dark:text-[#22D3EE]"
          >
            <Menu className="w-5 h-5" />
          </button>

          <img
            src={BRAND_EMBLEM_URL}
            alt="P.K. THE ENGLISH HUB POLL"
            referrerPolicy="no-referrer"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border border-[#F5B942] shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
              P.K. THE ENGLISH HUB POLL
            </p>
            <p className="text-[11px] text-amber-600 dark:text-[#F5B942] font-semibold truncate">
              रटो नहीं, सीखो!
            </p>
          </div>
        </div>

        {/* Middle: Search Bar (Desktop/Tablet) */}
        <div className="hidden md:flex flex-1 max-w-md relative">
          <Search className="w-4 h-4 text-[#38BDF8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search saved classes, notes..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#F5B942]"
          />
        </div>

        {/* Right: Live Status, Rank/PTS/Streak, Controls, Admin (Owner Only), Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap ${
              isLiveNow
                ? 'bg-[#EF4444] border-[#EF4444] text-white'
                : isScheduled
                  ? 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]'
                  : 'bg-emerald-50 dark:bg-[#0B1220] border-emerald-200 dark:border-[#253553] text-emerald-700 dark:text-[#10B981]'
            }`}
          >
            {isScheduled && <Clock className="w-3.5 h-3.5" />}
            <span>
              {isLiveNow
                ? 'LIVE CLASS ON'
                : isScheduled
                  ? 'CLASS SCHEDULED'
                  : 'Portal Connected'}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-extrabold tabular-nums whitespace-nowrap">
            <span className="text-slate-600 dark:text-slate-300">Rank #{myRank ?? '--'}</span>
            <span className="text-slate-400">·</span>
            <span className="text-amber-600 dark:text-[#F5B942]">{myEntry?.totalPoints ?? 0} PTS</span>
            <span className="text-slate-400">·</span>
            <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-[#10B981]">
              <Flame className="w-3.5 h-3.5" />
              {myEntry?.currentStreak ?? 0}
            </span>
          </div>

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                setNotifOpen((o) => !o);
              }}
              aria-label="Notifications"
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1F1A10] border border-slate-200 dark:border-[#F59E0B]/50 text-amber-600 dark:text-[#FBBF24] flex items-center justify-center relative"
            >
              <Bell className="w-4 h-4" />
              {(session?.pinnedAnnouncement || session?.isPollActive || isScheduled) && (
                <span className="w-2 h-2 rounded-full bg-[#EF4444] absolute top-1.5 right-1.5" />
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-3.5 shadow-2xl z-50 space-y-2">
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">Live Class Alerts</p>
                <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-2.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                  <p className="font-bold text-amber-600 dark:text-[#F5B942]">
                    {session?.isPollActive
                      ? `Poll Active: Q.${session.currentQuestionNo} (${session.pointsPerQuestion} PTS)`
                      : isLiveNow
                        ? 'Live Class Streaming'
                        : isScheduled
                          ? 'Class Scheduled — Waiting Room Open'
                          : 'Waiting for Next Live Class'}
                  </p>
                  {session?.pinnedAnnouncement ? (
                    <p>{session.pinnedAnnouncement}</p>
                  ) : (
                    <p>
                      {isScheduled
                        ? 'Enter the Live Quiz Room waiting room to chat before P.K. Sir goes live.'
                        : 'Join the Live Quiz Room when P.K. Sir starts a class.'}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={onToggleMuted}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] flex items-center justify-center"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-[#F43F5E]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#10B981]" />
            )}
          </button>

          {/* Dark / Light Mode Toggle */}
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label="Toggle Dark or Day Mode"
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-slate-700 dark:text-[#F5B942] flex items-center justify-center"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* STRICT OWNER-ONLY BUTTON: Never rendered in DOM for students or guests */}
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="px-3 py-2 rounded-xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span className="hidden sm:inline">Owner Admin</span>
            </button>
          )}

          {/* User Avatar + Profile Popover (My YouTube Handle) / Sign Out / Login */}
          {user ? (
            <div className="relative flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setProfileOpen((o) => !o);
                }}
                title="Student Profile & YouTube Handle"
                className="flex items-center gap-1.5 rounded-xl cursor-pointer focus:outline-none"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Student'}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-xl object-cover border border-[#F5B942]"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs flex items-center justify-center">
                    {(user.displayName || 'S').slice(0, 1).toUpperCase()}
                  </div>
                )}
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-11 w-80 bg-white dark:bg-[#131D31] border-2 border-[#253553] rounded-2xl p-4 shadow-2xl z-50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {user.displayName || 'Student'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {user.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProfileOpen(false)}
                      className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-[#0B1220] flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3 space-y-2">
                    <label className="text-[11px] font-extrabold text-amber-600 dark:text-[#F5B942] flex items-center gap-1.5">
                      <Youtube className="w-3.5 h-3.5 text-[#EF4444]" />
                      My YouTube Channel Handle / Name
                    </label>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Optional: Link your YouTube name/handle to prevent duplicate votes if you use both Website Poll and YT Live Chat.
                    </p>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={handleInput}
                        onChange={(e) => setHandleInput(e.target.value)}
                        placeholder="@yourhandle or YT Name"
                        maxLength={80}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-xs"
                      />
                      <button
                        type="button"
                        disabled={savingHandle}
                        onClick={handleSaveProfileYt}
                        className="px-3 py-1.5 rounded-lg bg-[#F5B942] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {handleSaved ? <Check className="w-3.5 h-3.5" /> : null}
                        {savingHandle ? '...' : handleSaved ? 'Saved' : 'Save'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={logout}
                title="Sign Out"
                aria-label="Sign Out"
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#2A121D] border border-slate-200 dark:border-[#F43F5E]/50 text-rose-600 dark:text-[#FB7185] hover:bg-rose-50 dark:hover:bg-[#3F1324] flex items-center justify-center"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : isPreviewMode ? (
            <button
              type="button"
              onClick={signInWithGmail}
              className="px-3 py-2 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              Gmail Login
            </button>
          ) : null}
        </div>
      </div>

      {/* Mobile Search Row */}
      <div className="mt-2 md:hidden relative">
        <Search className="w-4 h-4 text-[#38BDF8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search saved classes, notes..."
          className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#F5B942]"
        />
      </div>
    </header>
  );
}
