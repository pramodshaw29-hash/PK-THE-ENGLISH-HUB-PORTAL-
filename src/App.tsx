import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { DEFAULT_CHANNEL_CONFIG } from './lib/sampleData';
import { loadLocalClassHistory, saveLocalClassHistory } from './lib/utils';
import {
  DEFAULT_SESSION_ID,
  type AppSection,
  type ChannelConfig,
  type ClassHistoryRecord,
  type LeaderboardEntry,
  type QuizSession,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { TopHeader } from './components/TopHeader';
import { SidebarNav } from './components/SidebarNav';
import { StudentHome } from './components/StudentHome';
import { LiveQuizRoom } from './components/LiveQuizRoom';
import { AdminWorkspace } from './components/AdminWorkspace';
import {
  LeaderboardSection,
  RecordedClassViewer,
  ReportsSection,
} from './components/ReportsAndReplayView';

function PortalShell() {
  const { authReady, user, isAdmin, isBlocked, blockedReason, isPreviewMode, logout } = useAuth();
  const [darkMode, setDarkMode] = useState(true);
  const [muted, setMuted] = useState(false);
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [channel, setChannel] = useState<ChannelConfig>(DEFAULT_CHANNEL_CONFIG);
  const [session, setSession] = useState<QuizSession | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [classHistory, setClassHistory] = useState<ClassHistoryRecord[]>(() => loadLocalClassHistory());
  const [selectedRecordedClass, setSelectedRecordedClass] = useState<ClassHistoryRecord | null>(null);

  // Sync Dark / Light Mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Strict route guard: prevent manual /admin URL or state tampering by non-owners
  useEffect(() => {
    if (!authReady) return;
    const isAdminUrl = window.location.pathname.toLowerCase().includes('admin');
    if (!isAdmin && (activeSection === 'admin' || isAdminUrl)) {
      setActiveSection('dashboard');
      if (isAdminUrl) {
        window.history.replaceState(null, '', '/');
      }
    }
  }, [authReady, isAdmin, activeSection]);

  // Sync Channel Config from Firestore when authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    const path = 'portal_config/channel';
    const unsub = onSnapshot(
      doc(db, 'portal_config', 'channel'),
      (snap) => {
        if (snap.exists()) {
          setChannel({ ...DEFAULT_CHANNEL_CONFIG, ...(snap.data() as ChannelConfig) });
        } else {
          setChannel(DEFAULT_CHANNEL_CONFIG);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, path)
    );
    return () => unsub();
  }, [authReady, user]);

  // Sync Active Session
  const activeSessionId = channel.activeSessionId || DEFAULT_SESSION_ID;
  useEffect(() => {
    if (!authReady || !user) return;
    const path = `sessions/${activeSessionId}`;
    const unsub = onSnapshot(
      doc(db, 'sessions', activeSessionId),
      (snap) => {
        if (snap.exists()) {
          setSession(snap.data() as QuizSession);
        } else {
          setSession(null);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, path)
    );
    return () => unsub();
  }, [authReady, user, activeSessionId]);

  // Sync Top 50 Leaderboard
  useEffect(() => {
    if (!authReady || !user) return;
    const lbPath = `sessions/${activeSessionId}/leaderboard`;
    const qLb = query(
      collection(db, 'sessions', activeSessionId, 'leaderboard'),
      orderBy('totalPoints', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      qLb,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as LeaderboardEntry);
        list.sort((a, b) => {
          if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
          return (a.avgResponseMs || 999999) - (b.avgResponseMs || 999999);
        });
        setLeaderboard(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, lbPath)
    );
    return () => unsub();
  }, [authReady, user, activeSessionId]);

  // Sync Class History Archive (Firestore + localStorage cache)
  useEffect(() => {
    if (!authReady || !user) return;
    const hPath = 'class_history';
    const qHist = query(collection(db, 'class_history'), orderBy('savedAt', 'desc'), limit(30));
    const unsub = onSnapshot(
      qHist,
      (snap) => {
        const remote = snap.docs.map((d) => ({ id: d.id, ...(d.data() as ClassHistoryRecord) }));
        setClassHistory(remote);
        saveLocalClassHistory(remote);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, hPath)
    );
    return () => unsub();
  }, [authReady, user]);

  if (!authReady) {
    return (
      <div className="w-full min-h-screen bg-[#0B1220] flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-9 h-9 text-[#F5B942] animate-spin" />
        <p className="text-sm font-bold text-slate-300">Loading P.K. THE ENGLISH HUB POLL...</p>
      </div>
    );
  }

  if (!user && !isPreviewMode) {
    return <LoginScreen darkMode={darkMode} onToggleDarkMode={() => setDarkMode((d) => !d)} />;
  }

  // Strictly block access if Owner blocked this student
  if (isBlocked && !isAdmin) {
    return (
      <div className="w-full min-h-screen bg-[#0B1220] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-[#131D31] border-2 border-[#F43F5E] rounded-3xl p-7 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#F43F5E] text-white flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold text-white">Access Restricted — Contact P.K. Sir.</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            {blockedReason || 'Your account has been restricted from entering live quizzes and chats.'}
          </p>
          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[44px] rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const myIndex = leaderboard.findIndex((e) => e.userId === user?.uid);
  const myEntry = myIndex >= 0 ? leaderboard[myIndex] : null;
  const myRank = myIndex >= 0 ? myIndex + 1 : null;

  const handleSelectSection = (sec: AppSection) => {
    if (sec === 'admin' && !isAdmin) {
      setActiveSection('dashboard');
      return;
    }
    setSelectedRecordedClass(null);
    setActiveSection(sec);
  };

  // Owner-only Edit / Delete Class History handlers
  const handleEditHistoryRecord = async (id: string, patch: Partial<ClassHistoryRecord>) => {
    if (!isAdmin) return;
    await updateDoc(doc(db, 'class_history', id), {
      ...patch,
      savedAt: serverTimestamp(),
    });
  };

  const handleDeleteHistoryRecord = async (id: string) => {
    if (!isAdmin) return;
    await deleteDoc(doc(db, 'class_history', id));
    const filtered = classHistory.filter((c) => c.id !== id);
    setClassHistory(filtered);
    saveLocalClassHistory(filtered);
  };

  // Owner-only Leaderboard Delete / Reset handlers
  const handleDeleteLeaderboardEntry = async (userId: string) => {
    if (!isAdmin) return;
    await deleteDoc(doc(db, 'sessions', activeSessionId, 'leaderboard', userId));
  };

  const handleResetLeaderboard = async () => {
    if (!isAdmin) return;
    const snap = await getDocs(
      query(collection(db, 'sessions', activeSessionId, 'leaderboard'), limit(500))
    );
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  };

  return (
    <div className="w-full min-h-screen overflow-x-hidden bg-slate-50 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col">
      <TopHeader
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        muted={muted}
        onToggleMuted={() => setMuted((m) => !m)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        myRank={myRank}
        myEntry={myEntry}
        session={session}
        onOpenAdmin={() => {
          if (isAdmin) {
            setSelectedRecordedClass(null);
            setActiveSection('admin');
          }
        }}
        onToggleMobileMenu={() => setMobileMenuOpen(true)}
      />

      <div className="flex-1 w-full flex">
        <SidebarNav
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <main className="flex-1 min-w-0 p-4 sm:p-6 pb-32 lg:pb-6">
          {selectedRecordedClass ? (
            <RecordedClassViewer
              record={selectedRecordedClass}
              onBack={() => setSelectedRecordedClass(null)}
            />
          ) : (
            <>
              {(activeSection === 'dashboard' || activeSection === 'history') && (
                <StudentHome
                  section={activeSection}
                  channel={channel}
                  session={session}
                  leaderboard={leaderboard}
                  classHistory={classHistory}
                  searchQuery={searchQuery}
                  onEnterLiveRoom={() => setActiveSection('live_room')}
                  onOpenRecordedClass={(rec) => setSelectedRecordedClass(rec)}
                  onOpenHistory={() => setActiveSection('history')}
                  onOpenLeaderboard={() => setActiveSection('leaderboard')}
                  onOpenAdmin={() => isAdmin && setActiveSection('admin')}
                  onEditHistoryRecord={isAdmin ? handleEditHistoryRecord : undefined}
                  onDeleteHistoryRecord={isAdmin ? handleDeleteHistoryRecord : undefined}
                />
              )}

              {activeSection === 'live_room' && (
                <LiveQuizRoom
                  sessionId={activeSessionId}
                  channel={channel}
                  session={session}
                  leaderboard={leaderboard}
                  muted={muted}
                  onBack={() => setActiveSection('dashboard')}
                />
              )}

              {activeSection === 'leaderboard' && (
                <LeaderboardSection
                  leaderboard={leaderboard}
                  myRank={myRank}
                  myEntry={myEntry}
                  onGoToLivePoll={() => setActiveSection('live_room')}
                  onDeleteEntry={isAdmin ? handleDeleteLeaderboardEntry : undefined}
                  onResetLeaderboard={isAdmin ? handleResetLeaderboard : undefined}
                />
              )}

              {activeSection === 'reports' && (
                <ReportsSection
                  myEntry={myEntry}
                  myRank={myRank}
                  classHistory={classHistory}
                  onResumeLive={() => setActiveSection('live_room')}
                  onWatchRecorded={(rec) => setSelectedRecordedClass(rec)}
                />
              )}

              {activeSection === 'admin' && isAdmin && (
                <AdminWorkspace
                  sessionId={activeSessionId}
                  channel={channel}
                  session={session}
                  classHistory={classHistory}
                  onExitToStudent={() => setActiveSection('dashboard')}
                  onSyncLocalHistory={(items) => {
                    setClassHistory(items);
                    saveLocalClassHistory(items);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PortalShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
