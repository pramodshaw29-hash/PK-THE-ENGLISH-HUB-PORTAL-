import { X, KeyRound, Database, ShieldCheck, Youtube, FileSpreadsheet } from 'lucide-react';
import { PRIMARY_ADMIN_EMAIL } from '../types';

interface SetupConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SetupConfigModal({ isOpen, onClose }: SetupConfigModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#070C16]/90 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#253553] bg-slate-50 dark:bg-[#0B1220]">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#F5B942]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Portal Setup, Keys & CSV Guide</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="w-8 h-8 rounded-lg bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-600 dark:text-[#F5B942] font-semibold">
              <Database className="w-4 h-4 shrink-0" />
              <span>1. Firebase Auth & Firestore Config</span>
            </div>
            <p>
              Connected via <code className="font-mono font-semibold">firebase-applet-config.json</code> using{' '}
              <code className="font-mono font-semibold">firestoreDatabaseId</code>. Security rules live in{' '}
              <code className="font-mono font-semibold">firestore.rules</code>.
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-[#10B981] font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>2. Strict Owner-Only Access</span>
            </div>
            <p>
              Owner Studio, Smartboard, Poll Controls, and Student Management are restricted exclusively to verified
              Owner email{' '}
              <code className="font-mono font-semibold">{PRIMARY_ADMIN_EMAIL}</code> configured in{' '}
              <code className="font-mono font-semibold">src/config/owner.ts</code> and enforced server-side in{' '}
              <code className="font-mono">firestore.rules</code>.
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-[#EF4444] font-semibold">
              <Youtube className="w-4 h-4 shrink-0" />
              <span>3. One-Link Live Video & Optional API Key</span>
            </div>
            <p>
              Going live needs only a single YouTube Live URL in{' '}
              <strong className="text-slate-900 dark:text-white">Owner → One-Link Live Setup</strong> — both the video
              player and YouTube Live Chat embed automatically with no API key required. You may optionally add a{' '}
              <code className="font-mono font-semibold">YOUTUBE_API_KEY</code> under Optional Advanced Settings to
              auto-read A/B/C/D votes from YouTube Live Chat.
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-sky-500 font-semibold">
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>4. Sample Question Bank CSV Format</span>
            </div>
            <pre className="p-2 rounded-lg bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] font-mono text-[10px] overflow-x-auto">
{`Question,Format,OptionA,OptionB,OptionC,OptionD,Answer,Explanation
"Who wrote Indian Civilization?",mcq,Tagore,Gandhi,Nehru,Patel,B,"Mahatma Gandhi wrote it"
"Water boils at 100C",true_false,,,,,TRUE,"Standard boiling point"`}
            </pre>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B1220] border-t border-slate-200 dark:border-[#253553]">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] font-bold text-xs hover:bg-[#e7ad37] transition-colors"
          >
            Close Guide
          </button>
        </div>
      </div>
    </div>
  );
}
