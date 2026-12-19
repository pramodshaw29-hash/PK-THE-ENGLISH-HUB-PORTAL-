import {
  Tv,
  Zap,
  Trophy,
  MessageSquareText,
  Loader2,
  AlertCircle,
  Sun,
  Moon,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BRAND_EMBLEM_URL } from '../types';

interface LoginScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function LoginScreen({ darkMode, onToggleDarkMode }: LoginScreenProps) {
  const { signInWithGmail, authLoading, authError, clearAuthError } = useAuth();

  const highlights = [
    {
      icon: Tv,
      title: 'Live YouTube Polls',
      desc: 'Watch live classes & vote A/B/C/D in real time directly with P.K. Sir.',
      iconBg: 'bg-[#EF4444]/15 border-[#EF4444]/40',
      accent: 'text-[#EF4444]',
    },
    {
      icon: Zap,
      title: 'Fastest Finger First',
      desc: 'Millisecond precision speed ranking with live streaks & bonus points.',
      iconBg: 'bg-[#F5B942]/15 border-[#F5B942]/45',
      accent: 'text-[#F5B942]',
    },
    {
      icon: Trophy,
      title: 'Real-Time Leaderboard',
      desc: 'Top 50 live standings, instant scorecards & downloadable PNG rank cards.',
      iconBg: 'bg-[#10B981]/15 border-[#10B981]/45',
      accent: 'text-[#10B981]',
    },
    {
      icon: MessageSquareText,
      title: 'YT Chat Sync',
      desc: 'Portal votes and YouTube Live Chat A/B/C/D answers unified automatically.',
      iconBg: 'bg-[#38BDF8]/15 border-[#38BDF8]/45',
      accent: 'text-[#38BDF8]',
    },
  ];

  return (
    <div className="w-full min-h-screen bg-slate-100 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Clean Solid Full-Width Header */}
      <header className="w-full px-4 sm:px-8 py-3.5 bg-white dark:bg-[#131D31] border-b border-slate-200 dark:border-[#253553] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={BRAND_EMBLEM_URL}
            alt="P.K. THE ENGLISH HUB POLL crest"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover border-2 border-[#F5B942] shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-extrabold tracking-tight truncate">
              P.K. THE ENGLISH HUB POLL
            </p>
            <p className="text-[11px] sm:text-xs text-amber-600 dark:text-[#F5B942] font-bold truncate">
              रटो नहीं, सीखो! · Free Live MCQ Quiz Portal
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleDarkMode}
          aria-label="Toggle Light/Dark theme"
          className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] flex items-center justify-center text-slate-700 dark:text-[#F5B942] shrink-0 cursor-pointer"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      {/* Compact Responsive Split Hero (Zero awkward blank gap on mobile!) */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-5 sm:py-8 lg:py-10 flex flex-col lg:grid lg:grid-cols-12 gap-5 lg:gap-8 lg:items-center">
        {/* Right Sign-In Card shown cleanly right after hero on mobile without gap */}
        <div className="lg:col-span-7 space-y-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F5B942]/15 border border-[#F5B942]/40 text-[11px] font-extrabold tracking-wide text-amber-700 dark:text-[#F5B942]">
              <ShieldCheck className="w-3.5 h-3.5" />
              100% FREE LIVE QUIZ & SMARTBOARD PORTAL
            </span>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight text-balance">
              Master English Live with Real-Time YouTube Polls
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              रटो नहीं, सीखो! Join live classes, vote from the portal or YouTube Live Chat, earn streak bonuses, and climb the Top 50 leaderboard.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] hover:border-[#F5B942]/60 transition-colors rounded-2xl p-3.5 flex items-start gap-3"
                >
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${item.iconBg}`}
                  >
                    <Icon className={`w-5 h-5 ${item.accent}`} />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {item.title}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-snug">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Clean Public Sign-In Card */}
        <div className="lg:col-span-5 pb-10 lg:pb-0">
          <div className="bg-white dark:bg-[#131D31] border-2 border-slate-200 dark:border-[#253553] hover:border-[#F5B942]/50 transition-colors rounded-3xl p-6 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex flex-col items-center text-center space-y-2.5">
              <div className="w-20 h-20 rounded-2xl bg-[#0B1220] border-2 border-[#F5B942] overflow-hidden shadow-lg">
                <img
                  src={BRAND_EMBLEM_URL}
                  alt="P.K. THE ENGLISH HUB POLL"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Student & Teacher Sign In
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">
                Sign in with your verified Gmail account to vote in live polls, track streaks, and save your rank.
              </p>
            </div>

            {authError && (
              <div className="bg-rose-50 dark:bg-[#0B1220] border border-[#F43F5E] rounded-xl p-3 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                <AlertCircle className="w-4 h-4 text-[#F43F5E] shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1">
                  <p className="font-semibold">Sign-in interrupted</p>
                  <p>{authError}</p>
                </div>
                <button type="button" onClick={clearAuthError} className="font-bold underline cursor-pointer">
                  Dismiss
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={authLoading}
              onClick={signInWithGmail}
              className="w-full min-h-[54px] px-5 py-3.5 rounded-2xl bg-[#F5B942] hover:bg-[#e5aa35] active:scale-[0.99] disabled:opacity-60 text-[#0B1220] font-extrabold text-sm flex items-center justify-center gap-3 transition-transform shadow-lg cursor-pointer"
            >
              {authLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#0B1220"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
              )}
              <span>{authLoading ? 'Connecting Gmail...' : 'Login with Gmail'}</span>
            </button>

            <div className="pt-3 border-t border-slate-200 dark:border-[#253553] flex items-center justify-center text-xs font-bold text-slate-500 dark:text-slate-400">
              Free Live Educational Portal · Secure Gmail Sign-In
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
