import { useState } from 'react';
import {
  Tv,
  Zap,
  Trophy,
  MessageSquareText,
  HelpCircle,
  Loader2,
  AlertCircle,
  Eye,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BRAND_EMBLEM_URL } from '../types';
import { SetupConfigModal } from './SetupConfigModal';

interface LoginScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function LoginScreen({ darkMode, onToggleDarkMode }: LoginScreenProps) {
  const { signInWithGmail, enterGuestPreview, authLoading, authError, clearAuthError } = useAuth();
  const [setupOpen, setSetupOpen] = useState(false);

  const highlights = [
    {
      icon: Tv,
      title: 'Live YouTube Polls',
      desc: 'Watch live classes & vote A/B/C/D, True/False, Multi-Select, or Short-Text in real time.',
      accent: 'text-[#EF4444]',
    },
    {
      icon: Zap,
      title: 'Fastest Finger First',
      desc: 'Millisecond precision response tracking with streaks & bonus multipliers.',
      accent: 'text-[#F5B942]',
    },
    {
      icon: Trophy,
      title: 'Real-Time Leaderboard',
      desc: 'Live Top 50 rankings, instant scorecards & downloadable PNG rank cards.',
      accent: 'text-[#10B981]',
    },
    {
      icon: MessageSquareText,
      title: 'YT Chat Sync',
      desc: 'Portal button taps and YouTube Live Chat A/B/C/D answers unified seamlessly.',
      accent: 'text-sky-500',
    },
  ];

  return (
    <div className="w-full min-h-screen bg-slate-100 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Full-Width Top Bar */}
      <header className="w-full px-4 sm:px-8 py-4 bg-white dark:bg-[#131D31] border-b border-slate-200 dark:border-[#253553] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src={BRAND_EMBLEM_URL}
            alt="P.K. THE ENGLISH HUB POLL crest"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover border border-[#F5B942]"
          />
          <div>
            <p className="text-sm sm:text-base font-extrabold tracking-tight">P.K. THE ENGLISH HUB POLL</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">रटो नहीं, सीखो! · Free Live MCQ Quiz Portal</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label="Toggle Light/Dark theme"
            className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] flex items-center justify-center text-slate-700 dark:text-[#F5B942]"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold text-slate-700 dark:text-[#F5B942] inline-flex items-center gap-1.5"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="hidden sm:inline">Config & Setup</span>
          </button>
        </div>
      </header>

      {/* Main Responsive Split Hero */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Hero Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-extrabold tracking-wider text-amber-600 dark:text-[#F5B942]">
              100% FREE LIVE EDUCATIONAL QUIZ & SMARTBOARD PORTAL
            </p>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight text-balance">
              Master English Live with Real-Time YouTube Polls & Fastest Finger Quizzes
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl">
              रटो नहीं, सीखो! Join P.K. THE ENGLISH HUB live classes, vote directly from the portal or YouTube Live
              Chat, earn streak bonuses, and climb the Bihar Board Top 50 leaderboard.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4 space-y-2"
                >
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] flex items-center justify-center">
                    <Icon className={`w-5 h-5 ${item.accent}`} />
                  </div>
                  <h2 className="text-sm font-bold">{item.title}</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Sign-In Card */}
        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-3xl p-6 sm:p-8 space-y-6 shadow-xl">
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="w-20 h-20 rounded-2xl bg-[#0B1220] border-2 border-[#F5B942] overflow-hidden">
                <img
                  src={BRAND_EMBLEM_URL}
                  alt="P.K. THE ENGLISH HUB POLL"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <h2 className="text-xl font-extrabold">Student & Teacher Sign In</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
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
                <button type="button" onClick={clearAuthError} className="font-bold underline">
                  Dismiss
                </button>
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={authLoading}
                onClick={signInWithGmail}
                className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-[#F5B942] hover:bg-[#e5aa35] active:scale-[0.99] disabled:opacity-60 text-[#0B1220] font-extrabold text-sm flex items-center justify-center gap-3 transition-transform shadow-lg cursor-pointer"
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

              <button
                type="button"
                onClick={enterGuestPreview}
                className="w-full min-h-[46px] px-5 py-3 rounded-2xl bg-slate-100 dark:bg-[#1A2740] hover:bg-slate-200 dark:hover:bg-[#253553] border border-slate-200 dark:border-[#253553] text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Eye className="w-4 h-4 text-[#10B981]" />
                <span>Explore Live Portal Preview (Guest Demo)</span>
              </button>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-[#253553] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Free Educational Portal</span>
              <button
                type="button"
                onClick={() => setSetupOpen(true)}
                className="text-amber-600 dark:text-[#F5B942] font-bold hover:underline"
              >
                Setup & CSV Guide
              </button>
            </div>
          </div>
        </div>
      </main>

      <SetupConfigModal isOpen={setupOpen} onClose={() => setSetupOpen(false)} />
    </div>
  );
}
