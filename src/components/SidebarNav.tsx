import {
  LayoutDashboard,
  Radio,
  History,
  Trophy,
  BarChart2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppSection } from '../types';

interface SidebarNavProps {
  activeSection: AppSection;
  onSelectSection: (sec: AppSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function SidebarNav({
  activeSection,
  onSelectSection,
  mobileOpen,
  onCloseMobile,
}: SidebarNavProps) {
  const { isAdmin } = useAuth();

  const navItems: Array<{ id: AppSection; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'live_room', label: 'Live Quiz Room', icon: Radio },
    { id: 'history', label: 'Live Class History', icon: History },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'reports', label: 'My Quiz Reports', icon: BarChart2 },
    { id: 'admin', label: 'Owner Admin & Board', icon: ShieldCheck, adminOnly: true },
  ];

  // STRICT OWNER-ONLY RENDERING: Admin entry never rendered in DOM for students or guests
  const visibleItems = navItems.filter((item) => !item.adminOnly || isAdmin);

  const handleSelect = (id: AppSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-white dark:bg-[#131D31] border-r border-slate-200 dark:border-[#253553] p-4 gap-1.5">
        <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Portal Navigation
        </p>
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-3 transition-colors text-left cursor-pointer ${
                active
                  ? 'bg-[#F5B942] text-[#0B1220]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A2740]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#070C16]/80" onClick={onCloseMobile} />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-[#131D31] border-r border-slate-200 dark:border-[#253553] h-full p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#253553]">
              <span className="text-sm font-extrabold text-slate-900 dark:text-white">Menu</span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close menu"
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 flex-1 overflow-y-auto pt-2">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full px-3.5 py-3 rounded-xl text-xs font-bold flex items-center gap-3 transition-colors text-left ${
                      active
                        ? 'bg-[#F5B942] text-[#0B1220]'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A2740]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {/* Mobile Compact Bottom Tab Bar with generous safe-area clearance above floating Netlify badge */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white dark:bg-[#131D31] border-t-2 border-slate-200 dark:border-[#253553] grid grid-cols-5 px-1.5 pt-1.5"
        style={{ paddingBottom: 'max(2.75rem, calc(env(safe-area-inset-bottom) + 2.25rem))' }}
      >
        {[
          { id: 'dashboard' as const, label: 'Home', icon: LayoutDashboard },
          { id: 'live_room' as const, label: 'Live', icon: Radio },
          { id: 'history' as const, label: 'History', icon: History },
          { id: 'leaderboard' as const, label: 'Ranks', icon: Trophy },
          { id: 'reports' as const, label: 'Reports', icon: BarChart2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition-colors ${
                active
                  ? 'bg-[#F5B942]/15 text-amber-600 dark:text-[#F5B942]'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
