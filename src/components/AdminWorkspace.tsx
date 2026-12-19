import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Play,
  Square,
  SkipForward,
  RotateCcw,
  RefreshCw,
  Trash2,
  Undo2,
  Download,
  BarChart3,
  KeyRound,
  PenTool,
  Sliders,
  Eye,
  EyeOff,
  CheckCircle2,
  Zap,
  HelpCircle,
  Loader2,
  Repeat,
  Trophy,
  ShieldAlert,
  Hand,
  FileDown,
  Save,
  Upload,
  AlertTriangle,
  Users,
  Pin,
  PinOff,
  Radio,
  StopCircle,
  Ban,
  UserCheck,
  Search,
  ChevronDown,
  Plus,
  Clock,
  Shield,
  Gauge,
} from 'lucide-react';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { jsPDF } from 'jspdf';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { loadSmartboardSlides, saveSmartboardSlides } from '../lib/smartboardStorage';
import { launchConfetti, playCorrectSound } from '../lib/soundAndConfetti';
import {
  addTodayYtQuota,
  exportLeaderboardToCsv,
  exportRegisteredStudentsCsv,
  extractVideoId,
  formatSeconds,
  getTimestampMs,
  getYouTubeThumbnailUrl,
  loadTodayYtQuota,
  normalizeHandle,
  parseAnswerOption,
  parseQuestionBankCsv,
  recalculateQuestionNumbers,
} from '../lib/utils';
import {
  fetchLiveChatMessagesDirect,
  fetchVideoLiveDetailsDirect,
  loadLocalYtSettings,
  sanitizeApiKey,
  sanitizeChannelInput,
  saveLocalYtSettings,
  validateChannelDirect,
} from '../lib/youtubeDirectApi';
import type {
  AnswerKeyEntry,
  ChannelConfig,
  ChatMessage,
  ClassHistoryRecord,
  FastestResponder,
  LeaderboardEntry,
  PollAnswer,
  PollCounts,
  PollOption,
  PortalChatMessage,
  QuestionAccuracyStat,
  QuestionBankItem,
  QuestionFormat,
  QuizSession,
  RegisteredStudent,
  SmartboardSlide,
  StudentDoubt,
} from '../types';
import { SmartboardCanvas } from './SmartboardCanvas';
import { VisualAnswerKeyPanel } from './VisualAnswerKeyPanel';
import { SetupConfigModal } from './SetupConfigModal';

type AdminTab = 'controls' | 'smartboard' | 'answer_key' | 'analytics' | 'students' | 'moderation';

interface AdminWorkspaceProps {
  sessionId: string;
  channel: ChannelConfig;
  session: QuizSession | null;
  classHistory: ClassHistoryRecord[];
  onExitToStudent: () => void;
  onSyncLocalHistory?: (items: ClassHistoryRecord[]) => void;
}

const POINTS_CHIPS = [10, 20, 50, 100];
const TIMER_CHIPS = [10, 15, 30, 45, 60];
const OPTIONS: PollOption[] = ['A', 'B', 'C', 'D'];

const DEFAULT_SLIDES: SmartboardSlide[] = [
  { pageNumber: 1, title: 'Intro / Slide 1', background: 'dark_navy', strokes: [], items: [] },
  { pageNumber: 2, title: 'Question Slide 2', background: 'dark_navy', strokes: [], items: [] },
  { pageNumber: 3, title: 'Question Slide 3', background: 'dark_navy', strokes: [], items: [] },
];

export function AdminWorkspace({
  sessionId,
  channel,
  session,
  classHistory,
  onExitToStudent,
  onSyncLocalHistory,
}: AdminWorkspaceProps) {
  const { user, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('controls');
  const [setupOpen, setSetupOpen] = useState(false);

  // One-Link Live Setup & Controls State
  const [activeVideoInput, setActiveVideoInput] = useState(session?.videoId || channel.activeVideoId || '');
  const [sessionTitle, setSessionTitle] = useState(session?.title || 'P.K. THE ENGLISH HUB — Live MCQ Class');
  const [videoDescription, setVideoDescription] = useState(
    session?.videoDescription || 'Free live English MCQ & Grammar Poll Session. रटो नहीं, सीखो!'
  );
  const [scheduleText, setScheduleText] = useState(session?.scheduleText || 'Daily Live English Practice');
  const [announcementInput, setAnnouncementInput] = useState(session?.pinnedAnnouncement || '');
  const [questionPrompt, setQuestionPrompt] = useState(session?.questionPrompt || '');
  const [customPoints, setCustomPoints] = useState(String(session?.pointsPerQuestion || 50));
  const [customTimer, setCustomTimer] = useState(String(session?.timerSeconds || 30));

  // Optional Advanced API Settings (Direct Client-Side YouTube Data API v3)
  const localYtInit = useMemo(() => loadLocalYtSettings(), []);
  const [channelInput, setChannelInput] = useState(
    localYtInit.channelInput || channel.channelUrl || channel.channelHandle || 'https://www.youtube.com/@pktheenglishhub'
  );
  const [youtubeApiKey, setYoutubeApiKey] = useState(localYtInit.youtubeApiKey || '');
  const [showApiKey, setShowApiKey] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [manualFetchLoading, setManualFetchLoading] = useState(false);
  const [liveActionLoading, setLiveActionLoading] = useState(false);
  const [liveStatusFeedback, setLiveStatusFeedback] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<{ tone: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const [manualFetchFeedback, setManualFetchFeedback] = useState<{ tone: 'ok' | 'error' | 'warn'; text: string } | null>(null);

  // Moderation State
  const [profanityInput, setProfanityInput] = useState((session?.profanityList || ['spam', 'scam']).join(', '));
  const [doubts, setDoubts] = useState<StudentDoubt[]>([]);

  // Registered Students Manager State
  const [students, setStudents] = useState<RegisteredStudent[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [minZeroFloor, setMinZeroFloor] = useState(true);
  const [customDeltaByUid, setCustomDeltaByUid] = useState<Record<string, string>>({});
  const [adjustReasonByUid, setAdjustReasonByUid] = useState<Record<string, string>>({});
  const [studentFeedback, setStudentFeedback] = useState<string | null>(null);

  // Smartboard & Question Bank / Answer Key State
  const [slides, setSlides] = useState<SmartboardSlide[]>(DEFAULT_SLIDES);
  const slidesLoadedRef = useRef(false);
  const [currentSlidePage, setCurrentSlidePage] = useState<number>(session?.currentSlidePage || 1);
  const [answerKeyEntries, setAnswerKeyEntries] = useState<AnswerKeyEntry[]>([
    { pageNumber: 1, title: 'Intro / Slide 1', isSkipped: true, questionNo: null, correctOption: 'A' },
    { pageNumber: 2, title: 'Question Slide 2', isSkipped: false, questionNo: 1, correctOption: 'A' },
    { pageNumber: 3, title: 'Question Slide 3', isSkipped: false, questionNo: 2, correctOption: 'B' },
  ]);
  const [questionBank, setQuestionBank] = useState<QuestionBankItem[]>([]);
  const [manualCorrectText, setManualCorrectText] = useState('A');

  // Analytics & Unified Voting + Quota Protection + Diagnostics State
  const [currentAnswers, setCurrentAnswers] = useState<PollAnswer[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [ytPollStatus, setYtPollStatus] = useState<string>('Idle');
  const [quotaUsedToday, setQuotaUsedToday] = useState<number>(() => loadTodayYtQuota());
  const [ytApiPausedReason, setYtApiPausedReason] = useState<string | null>(null);
  const [activeLiveChatId, setActiveLiveChatId] = useState<string>(session?.activeLiveChatId || '');
  const [liveBroadcastContent, setLiveBroadcastContent] = useState<'live' | 'upcoming' | 'none' | ''>(
    session?.liveBroadcastContent || ''
  );
  const [lastSyncTimeLabel, setLastSyncTimeLabel] = useState<string>('--:--:--');
  const [ytCommentsLoadedCount, setYtCommentsLoadedCount] = useState<number>(0);
  const [ytVotesCountedTotal, setYtVotesCountedTotal] = useState<number>(0);
  const [ytPollIntervalSec, setYtPollIntervalSec] = useState<6 | 10 | 15>(
    localYtInit.ytPollIntervalSec ||
      (session?.ytChatPollIntervalSec === 6 || session?.ytChatPollIntervalSec === 15
        ? session.ytChatPollIntervalSec
        : 10)
  );
  const [mirrorDuringPollOff, setMirrorDuringPollOff] = useState<boolean>(
    localYtInit.mirrorDuringPollOff ?? session?.mirrorChatDuringPollOff ?? true
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [historyFeedback, setHistoryFeedback] = useState<string | null>(null);
  const [portalChatMessages, setPortalChatMessages] = useState<Array<PortalChatMessage & { id: string }>>([]);
  const [syncedYtMessages, setSyncedYtMessages] = useState<ChatMessage[]>([]);
  const processedPortalVoteIdsRef = useRef<Set<string>>(new Set());

  const ytPageTokenRef = useRef<string>('');
  const ytChatCacheRef = useRef<ChatMessage[]>([]);
  const ytVotedIdsRef = useRef<Set<string>>(new Set());
  const ytFirstFetchDoneForChatRef = useRef<string>('');
  const ytActiveChatIdRef = useRef<string>(session?.activeLiveChatId || '');
  const ytGraceTimerRef = useRef<number | null>(null);
  const ytPollingInFlightRef = useRef<boolean>(false);
  const currentAnswersRef = useRef<PollAnswer[]>([]);
  const lastAggregatePushRef = useRef<number>(0);
  const autoStoppingRef = useRef<boolean>(false);
  const sessionRef = useRef<QuizSession | null>(session);
  sessionRef.current = session;
  ytActiveChatIdRef.current = activeLiveChatId;

  // Strict guard inside component: render nothing for non-owners
  if (!isAdmin) return null;

  const extractedVideoId = useMemo(() => extractVideoId(activeVideoInput), [activeVideoInput]);
  const previewThumbUrl = extractedVideoId ? getYouTubeThumbnailUrl(extractedVideoId) : '';

  // Load Smartboard slides from IndexedDB + localStorage fallback on mount
  useEffect(() => {
    let active = true;
    loadSmartboardSlides().then((loaded) => {
      if (!active) return;
      if (loaded && loaded.length > 0) {
        setSlides(loaded);
      }
      slidesLoadedRef.current = true;
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-save Smartboard slides once loaded
  useEffect(() => {
    if (!slidesLoadedRef.current) return;
    void saveSmartboardSlides(slides);
  }, [slides]);

  // Load saved Admin API Key (Owner-only Firestore + localStorage fallback)
  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'portal_config', 'admin_secrets'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as { youtubeApiKey?: string; chatPollIntervalMs?: number };
          if (data.youtubeApiKey) {
            setYoutubeApiKey(sanitizeApiKey(data.youtubeApiKey));
          }
          if (data.chatPollIntervalMs === 6000 || data.chatPollIntervalMs === 10000 || data.chatPollIntervalMs === 15000) {
            setYtPollIntervalSec((data.chatPollIntervalMs / 1000) as 6 | 10 | 15);
          }
        }
      })
      .catch(() => {});
  }, [user]);

  // Keep activeLiveChatId & liveBroadcastContent mirrored from session updates
  useEffect(() => {
    if (session?.activeLiveChatId !== undefined) {
      setActiveLiveChatId(session.activeLiveChatId || '');
    }
    if (session?.liveBroadcastContent) {
      setLiveBroadcastContent(session.liveBroadcastContent);
    }
  }, [session?.activeLiveChatId, session?.liveBroadcastContent]);

  // Load Answer Key & Question Bank from Firestore (with localStorage fallback)
  useEffect(() => {
    if (!user) return;
    try {
      const localRaw = localStorage.getItem(`pk_answer_key_${sessionId}`);
      if (localRaw) {
        const parsed = JSON.parse(localRaw) as AnswerKeyEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAnswerKeyEntries(recalculateQuestionNumbers(parsed));
        }
      }
    } catch {
      // ignore
    }
    getDoc(doc(db, 'sessions', sessionId, 'answer_key', 'sheet'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as { entries?: AnswerKeyEntry[] };
          if (data.entries && data.entries.length > 0) {
            setAnswerKeyEntries(recalculateQuestionNumbers(data.entries));
          }
        }
      })
      .catch(() => {});

    getDoc(doc(db, 'sessions', sessionId, 'question_bank', 'items'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as { items?: QuestionBankItem[] };
          if (data.items) setQuestionBank(data.items);
        }
      })
      .catch(() => {});
  }, [sessionId, user]);

  // Sync form fields on initial session load
  useEffect(() => {
    if (!session) return;
    setSessionTitle(session.title);
    if (session.videoDescription) setVideoDescription(session.videoDescription);
    if (session.scheduleText) setScheduleText(session.scheduleText);
    if (session.videoId && !activeVideoInput) setActiveVideoInput(session.videoId);
    if (session.pinnedAnnouncement !== undefined) setAnnouncementInput(session.pinnedAnnouncement);
    setCustomPoints(String(session.pointsPerQuestion || 50));
    setCustomTimer(String(session.timerSeconds || 30));
    if (session.ytChatPollIntervalSec === 6 || session.ytChatPollIntervalSec === 10 || session.ytChatPollIntervalSec === 15) {
      setYtPollIntervalSec(session.ytChatPollIntervalSec);
    }
    if (typeof session.mirrorChatDuringPollOff === 'boolean') {
      setMirrorDuringPollOff(session.mirrorChatDuringPollOff);
    }
  }, [session?.title]);

  const didResetPollOnMountRef = useRef(false);

  // Ensure session exists with strict default Poll: OFF & reset stale active poll on Admin refresh
  useEffect(() => {
    if (!user) return;
    if (session === null) {
      const sessionRef = doc(db, 'sessions', sessionId);
      getDoc(sessionRef).then((snap) => {
        if (!snap.exists()) {
          setDoc(sessionRef, {
            ownerId: user.uid,
            title: 'P.K. THE ENGLISH HUB — Live MCQ Class',
            videoId: '',
            videoTitle: 'P.K. THE ENGLISH HUB — Live MCQ Class',
            videoDescription: 'Free live English MCQ & Grammar Poll Session. रटो नहीं, सीखो!',
            scheduleText: 'Daily Live English Practice',
            sessionStatus: 'idle',
            liveStartedAtMs: 0,
            isPollActive: false,
            currentQuestionNo: 1,
            currentSlidePage: 1,
            pollStartedAtMs: 0,
            timerSeconds: 30,
            pointsPerQuestion: 50,
            questionFormat: 'mcq',
            negativeMarking: false,
            negativePoints: 10,
            blindMode: false,
            streakMultiplier: true,
            ytChatPollIntervalSec: 10,
            mirrorChatDuringPollOff: true,
            deletedChatMessageIds: [],
            pinnedAnnouncement: '',
            explanationPopup: '',
            podiumVisible: false,
            mutedUsers: [],
            profanityList: ['spam', 'scam'],
            questionStats: {},
            showResult: false,
            revealedCorrectOption: '',
            questionPrompt: '',
            counts: { A: 0, B: 0, C: 0, D: 0, TRUE: 0, FALSE: 0, portal: 0, ytChat: 0, total: 0 },
            fastestResponders: [],
            confettiNonce: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `sessions/${sessionId}`));
        }
      });
      return;
    }

    if (!didResetPollOnMountRef.current) {
      didResetPollOnMountRef.current = true;
      if (session.isPollActive) {
        updateDoc(doc(db, 'sessions', sessionId), {
          isPollActive: false,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
  }, [user, session, sessionId]);

  // Listen to Registered Students (/users collection, Owner-only)
  useEffect(() => {
    if (!user) return;
    const usersPath = 'users';
    const qUsers = query(collection(db, 'users'), limit(200));
    const unsub = onSnapshot(
      qUsers,
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data() as RegisteredStudent;
          return {
            ...data,
            uid: data.uid || d.id,
            status: data.status || 'active',
          };
        });
        list.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
        setStudents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, usersPath)
    );
    return () => unsub();
  }, [user]);

  // High-precision timer tick
  useEffect(() => {
    if (!session?.isPollActive) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 150);
    return () => window.clearInterval(id);
  }, [session?.isPollActive, session?.pollStartedAtMs, session?.pollStartedAt]);

  const currentQ = session?.currentQuestionNo || 1;
  const activeKeyEntry = useMemo(
    () => answerKeyEntries.find((e) => !e.isSkipped && e.questionNo === currentQ) || null,
    [answerKeyEntries, currentQ]
  );

  useEffect(() => {
    if (activeKeyEntry) setManualCorrectText(activeKeyEntry.correctOption);
  }, [activeKeyEntry?.correctOption, currentQ]);

  const timerSeconds = session?.timerSeconds || 30;
  const startedAt = getTimestampMs(session?.pollStartedAt) || session?.pollStartedAtMs || 0;
  const remainingMs = session?.isPollActive
    ? Math.max(0, timerSeconds * 1000 - Math.max(0, nowMs - startedAt))
    : 0;
  const remainingSecCeil = Math.ceil(remainingMs / 1000);

  // Listen to Student Doubts & Raise Hand alerts
  useEffect(() => {
    if (!user) return;
    const doubtsPath = `sessions/${sessionId}/doubts`;
    const qDoubts = query(collection(db, 'sessions', sessionId, 'doubts'), limit(50));
    const unsub = onSnapshot(
      qDoubts,
      (snap) => {
        setDoubts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as StudentDoubt) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, doubtsPath)
    );
    return () => unsub();
  }, [sessionId, user]);

  // Listen to current question answers
  useEffect(() => {
    if (!user) return;
    const ansPath = `sessions/${sessionId}/answers`;
    const ansQuery = query(
      collection(db, 'sessions', sessionId, 'answers'),
      where('questionNo', '==', currentQ),
      limit(500)
    );
    const unsub = onSnapshot(
      ansQuery,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as PollAnswer);
        currentAnswersRef.current = docs;
        setCurrentAnswers(docs);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, ansPath)
    );
    return () => unsub();
  }, [sessionId, currentQ, user]);

  // Normalized YT Handle -> Student UID map for anti-duplicate Web + YT Chat voting
  const ytHandleToUidMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const st of students) {
      const norm = normalizeHandle(st.ytHandle);
      if (norm) map.set(norm, st.uid);
    }
    return map;
  }, [students]);

  // Listen to Top 200 Leaderboard entries (for live leaderboard + Registered Students mapping)
  useEffect(() => {
    if (!user) return;
    const lbPath = `sessions/${sessionId}/leaderboard`;
    const lbQuery = query(
      collection(db, 'sessions', sessionId, 'leaderboard'),
      orderBy('totalPoints', 'desc'),
      limit(200)
    );
    const unsub = onSnapshot(
      lbQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as LeaderboardEntry);
        list.sort((a, b) => {
          if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
          return (a.avgResponseMs || 999999) - (b.avgResponseMs || 999999);
        });
        setLeaderboard(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, lbPath)
    );
    return () => unsub();
  }, [sessionId, user]);

  // Listen to Portal Chat (for Smartboard Floating Chat + Owner backup A/B/C/D vote pickup!)
  useEffect(() => {
    if (!user) return;
    const qChat = query(
      collection(db, 'sessions', sessionId, 'portal_chat'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      qChat,
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as PortalChatMessage) }))
          .reverse();
        setPortalChatMessages(docs);

        // Backup Portal Chat A/B/C/D vote pickup (Default: ON)
        const s = sessionRef.current;
        if (!s || !s.isPollActive || s.portalChatVotePickup === false) return;
        const pollStartMs = getTimestampMs(s.pollStartedAt) || s.pollStartedAtMs || 0;
        if (pollStartMs <= 0) return;
        const mutedList = s.mutedUsers || [];
        const qNum = s.currentQuestionNo || 1;

        for (const msg of docs) {
          if (msg.role === 'owner' || msg.source !== 'portal') continue;
          const dedupKey = `${qNum}_${msg.id}`;
          if (processedPortalVoteIdsRef.current.has(dedupKey)) continue;
          const parsedOpt = parseAnswerOption(msg.text || '');
          if (!parsedOpt) continue;
          const msgMs = getTimestampMs(msg.createdAt);
          if (msgMs <= 0 || msgMs < pollStartMs - 1000) continue;
          if (mutedList.includes(msg.userId) || mutedList.includes(msg.displayName)) continue;

          processedPortalVoteIdsRef.current.add(dedupKey);
          const ansId = `q${qNum}_web_${msg.userId}`;
          const ansRef = doc(db, 'sessions', sessionId, 'answers', ansId);
          getDoc(ansRef)
            .then((existing) => {
              if (existing.exists()) return; // First valid vote wins!
              const speedMs = Math.max(50, Math.min(300000, msgMs - pollStartMs));
              return setDoc(ansRef, {
                userId: msg.userId,
                displayName: (msg.displayName || 'Student').slice(0, 100),
                questionNo: qNum,
                option: parsedOpt,
                source: 'portal',
                responseMs: speedMs,
                submittedAt: serverTimestamp(),
                createdAt: serverTimestamp(),
              });
            })
            .catch(() => {});
        }
      },
      () => {}
    );
    return () => unsub();
  }, [sessionId, user]);

  // Listen to mirrored YT Chat feed so Smartboard Floating Chat shows real comments immediately
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      doc(db, 'sessions', sessionId, 'chat_feed', 'latest'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { messages?: ChatMessage[] };
          setSyncedYtMessages((data.messages || []).slice(-50));
        }
      },
      () => {}
    );
    return () => unsub();
  }, [sessionId, user]);

  // Map UID -> { points, rank, lastAdjustReason }
  const leaderboardByUid = useMemo(() => {
    const map = new Map<string, { points: number; rank: number | null; entry: LeaderboardEntry }>();
    leaderboard.forEach((entry, index) => {
      map.set(entry.userId, { points: entry.totalPoints, rank: index + 1, entry });
    });
    return map;
  }, [leaderboard]);

  // Compute aggregated vote counts & fastest responders
  const aggregated = useMemo(() => {
    const counts: PollCounts = { A: 0, B: 0, C: 0, D: 0, TRUE: 0, FALSE: 0, portal: 0, ytChat: 0, total: 0 };
    for (const ans of currentAnswers) {
      if (ans.option === 'A' || ans.option === 'B' || ans.option === 'C' || ans.option === 'D') {
        counts[ans.option] += 1;
      } else if (ans.option === 'TRUE') {
        counts.TRUE = (counts.TRUE || 0) + 1;
      } else if (ans.option === 'FALSE') {
        counts.FALSE = (counts.FALSE || 0) + 1;
      }
      counts.total += 1;
      if (ans.source === 'yt_chat') counts.ytChat += 1;
      else counts.portal += 1;
    }

    const correctOpt = session?.showResult
      ? session.revealedCorrectOption || manualCorrectText
      : activeKeyEntry?.correctOption || manualCorrectText;

    const fastest: FastestResponder[] = [...currentAnswers]
      .filter((a) => !session?.showResult || a.option.toUpperCase() === correctOpt.toUpperCase())
      .sort((a, b) => a.responseMs - b.responseMs)
      .slice(0, 8)
      .map((a) => ({
        name: a.displayName,
        option: a.selectedOptions?.join(',') || a.textAnswer || a.option,
        responseMs: a.responseMs,
        source: a.source,
      }));

    return { counts, fastest };
  }, [currentAnswers, session?.showResult, session?.revealedCorrectOption, activeKeyEntry, manualCorrectText]);

  // Batch score YouTube Live Chat voters onto Leaderboard when a poll stops / reveals
  const scoreYtVotersForQuestion = async (
    chosenCorrect: string,
    qNo: number,
    answersSnapshot: PollAnswer[]
  ) => {
    const ytAnswers = answersSnapshot.filter((a) => a.source === 'yt_chat');
    if (ytAnswers.length === 0) return;

    const cleanCorrect = chosenCorrect.trim().toUpperCase();
    const basePts = session?.pointsPerQuestion || 50;
    const streakMult = session?.streakMultiplier !== false;
    const negMarking = Boolean(session?.negativeMarking);
    const negPts = session?.negativePoints || 10;

    const updates: Array<{ docId: string; payload: Record<string, unknown> }> = [];
    for (const ans of ytAnswers) {
      const lbDocId = ans.userId.startsWith('yt_') ? ans.userId : `yt_${ans.userId}`;
      let prev = leaderboardByUid.get(lbDocId)?.entry;
      if (!prev) {
        try {
          const snap = await getDoc(doc(db, 'sessions', sessionId, 'leaderboard', lbDocId));
          if (snap.exists()) prev = snap.data() as LeaderboardEntry;
        } catch {
          // ignore
        }
      }
      if (prev && prev.lastScoredQuestionNo >= qNo) continue;

      const isCorrect =
        ans.option.toUpperCase() === cleanCorrect ||
        (ans.textAnswer || '').trim().toUpperCase() === cleanCorrect ||
        (ans.selectedOptions || []).join(',').toUpperCase() === cleanCorrect;

      const nextStreak = isCorrect ? (prev?.currentStreak || 0) + 1 : 0;
      const streakBonus = isCorrect && streakMult && nextStreak >= 3 ? Math.round(basePts * 0.25) : 0;
      const earned = isCorrect ? basePts + streakBonus : negMarking ? -negPts : 0;
      const nextTotalPoints = Math.max(-10000, Math.min(1000000, (prev?.totalPoints || 0) + earned));
      const prevAnswered = prev?.answeredCount || 0;
      const nextAnswered = prevAnswered + 1;
      const nextCorrect = (prev?.correctCount || 0) + (isCorrect ? 1 : 0);
      const nextBestStreak = Math.max(prev?.bestStreak || 0, nextStreak);
      const respMs = Math.max(50, Math.min(300000, Math.round(ans.responseMs || 1000)));
      const nextAvgMs =
        prevAnswered > 0
          ? Math.round(((prev?.avgResponseMs || respMs) * prevAnswered + respMs) / nextAnswered)
          : respMs;
      const nextFastestMs = isCorrect
        ? prev?.fastestMs && prev.fastestMs > 0
          ? Math.min(prev.fastestMs, respMs)
          : respMs
        : prev?.fastestMs || 0;

      updates.push({
        docId: lbDocId,
        payload: {
          userId: lbDocId,
          displayName: (ans.displayName || 'YT Viewer').slice(0, 100),
          source: 'yt_chat',
          totalPoints: nextTotalPoints,
          correctCount: nextCorrect,
          answeredCount: nextAnswered,
          currentStreak: nextStreak,
          bestStreak: nextBestStreak,
          avgResponseMs: nextAvgMs,
          fastestMs: nextFastestMs,
          lastScoredQuestionNo: qNo,
          updatedAt: serverTimestamp(),
        },
      });
    }

    for (let i = 0; i < updates.length; i += 400) {
      const chunk = updates.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(doc(db, 'sessions', sessionId, 'leaderboard', item.docId), item.payload, {
          merge: true,
        });
      }
      await batch.commit().catch(() => {});
    }
  };

  // Auto-stop poll at 0s & update questionStats + score YT Chat voters
  useEffect(() => {
    if (!session?.isPollActive || startedAt <= 0 || remainingMs > 0 || autoStoppingRef.current) return;
    autoStoppingRef.current = true;
    const chosenCorrect = (
      session.questionFormat === 'mcq' || !session.questionFormat
        ? activeKeyEntry?.correctOption || manualCorrectText
        : manualCorrectText
    ).toUpperCase();

    const correctVotes = currentAnswers.filter(
      (a) =>
        a.option.toUpperCase() === chosenCorrect ||
        (a.textAnswer || '').trim().toLowerCase() === chosenCorrect.toLowerCase() ||
        (a.selectedOptions || []).join(',') === chosenCorrect
    ).length;
    const totalVotes = currentAnswers.length;
    const accuracyPct = totalVotes > 0 ? Math.round((correctVotes / totalVotes) * 100) : 0;

    const nextStats = {
      ...(session.questionStats || {}),
      [String(currentQ)]: {
        questionNo: currentQ,
        prompt: session.questionPrompt || `Question ${currentQ}`,
        totalVotes,
        correctVotes,
        accuracyPct,
      },
    };

    updateDoc(doc(db, 'sessions', sessionId), {
      isPollActive: false,
      showResult: true,
      revealedCorrectOption: chosenCorrect,
      questionStats: nextStats,
      updatedAt: serverTimestamp(),
    })
      .then(async () => {
        await scoreYtVotersForQuestion(chosenCorrect, currentQ, currentAnswers);
        // Schedule ONE 9s Grace Period final YouTube chat fetch so last-second comments aren't lost
        scheduleGraceFetchForClosedPoll(currentQ, startedAt, chosenCorrect);
      })
      .catch(() => {})
      .finally(() => {
        autoStoppingRef.current = false;
      });
  }, [session?.isPollActive, startedAt, remainingMs, activeKeyEntry, manualCorrectText, sessionId, currentAnswers, currentQ, session]);

  // Throttled broadcast (~1 update/sec) of aggregated counts
  useEffect(() => {
    if (!session) return;
    const prevTotal = session.counts?.total || 0;
    if (aggregated.counts.total === prevTotal && aggregated.counts.total === 0) return;
    if (
      aggregated.counts.A === (session.counts?.A || 0) &&
      aggregated.counts.B === (session.counts?.B || 0) &&
      aggregated.counts.C === (session.counts?.C || 0) &&
      aggregated.counts.D === (session.counts?.D || 0) &&
      aggregated.counts.total === prevTotal
    ) {
      return;
    }

    const now = Date.now();
    const delay = Math.max(0, 1000 - (now - lastAggregatePushRef.current));
    const timer = window.setTimeout(() => {
      lastAggregatePushRef.current = Date.now();
      updateDoc(doc(db, 'sessions', sessionId), {
        counts: aggregated.counts,
        fastestResponders: aggregated.fastest,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }, delay);

    return () => window.clearTimeout(timer);
  }, [aggregated, session, sessionId]);

  useEffect(() => {
    ytVotedIdsRef.current.clear();
  }, [currentQ]);

  // Track blocked student normalized YT handles so blocked students' YT votes are ignored
  const blockedYtHandlesSet = useMemo(() => {
    const set = new Set<string>();
    for (const st of students) {
      if (st.status === 'blocked') {
        const norm = normalizeHandle(st.ytHandle);
        if (norm) set.add(norm);
        const nameNorm = normalizeHandle(st.displayName);
        if (nameNorm) set.add(nameNorm);
      }
    }
    return set;
  }, [students]);

  const ytVotesCountedForCurrentQ = useMemo(
    () => currentAnswers.filter((a) => a.source === 'yt_chat').length,
    [currentAnswers]
  );

  // Sync live video details & activeLiveChatId directly from YouTube Data API v3 (Owner only)
  const resolveAndSaveVideoLiveChat = async (
    vid: string,
    rawKey: string
  ): Promise<{ ok: boolean; chatId: string; broadcast: 'live' | 'upcoming' | 'none'; reason?: string; errorCode?: string }> => {
    const cleanKey = sanitizeApiKey(rawKey);
    if (!vid || !cleanKey) {
      return { ok: false, chatId: '', broadcast: 'none', reason: 'Missing Video ID or API Key.' };
    }
    const details = await fetchVideoLiveDetailsDirect(vid, cleanKey);
    setQuotaUsedToday(addTodayYtQuota(details.quotaUnits));

    if (!details.ok) {
      return {
        ok: false,
        chatId: '',
        broadcast: 'none',
        reason: details.reason || 'Failed to inspect video.',
        errorCode: details.errorCode,
      };
    }

    const broadcast = details.liveBroadcastContent || 'none';
    const nextChatId = details.activeLiveChatId || '';

    // Reset pageToken & first-fetch baseline if chat ID changed
    if (nextChatId !== ytActiveChatIdRef.current) {
      ytPageTokenRef.current = '';
      ytFirstFetchDoneForChatRef.current = '';
    }

    setActiveLiveChatId(nextChatId);
    setLiveBroadcastContent(broadcast);

    await updateDoc(doc(db, 'sessions', sessionId), {
      activeLiveChatId: nextChatId,
      liveBroadcastContent: broadcast,
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return { ok: true, chatId: nextChatId, broadcast };
  };

  // Core single YouTube Live Chat fetch + optional vote counting helper (ZERO overlapping calls!)
  const runSingleYtChatFetch = async (opts: {
    chatId: string;
    apiKey: string;
    allowVoting: boolean;
    qNo: number;
    pollStartMs: number;
    isManual?: boolean;
    scoreAfterCorrectOpt?: string;
  }): Promise<{
    ok: boolean;
    pollingIntervalMillis: number;
    newComments: number;
    newVotes: number;
    errorCode?: string;
    reason?: string;
  }> => {
    if (ytPollingInFlightRef.current && !opts.isManual) {
      return { ok: true, pollingIntervalMillis: ytPollIntervalSec * 1000, newComments: 0, newVotes: 0 };
    }
    ytPollingInFlightRef.current = true;

    try {
      const res = await fetchLiveChatMessagesDirect({
        activeLiveChatId: opts.chatId,
        apiKey: opts.apiKey,
        pageToken: ytPageTokenRef.current,
      });

      setQuotaUsedToday(addTodayYtQuota(res.quotaUnits));
      const nowTimeStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });

      if (!res.ok) {
        if (
          res.errorCode &&
          ['quotaExceeded', 'forbidden', 'ipRefererBlocked', 'keyInvalid', 'accessNotConfigured', 'liveChatDisabled', 'liveChatEnded'].includes(
            res.errorCode
          )
        ) {
          setYtApiPausedReason(
            `${res.reason || res.errorCode}`
          );
        }
        setYtPollStatus(`Error: ${res.errorCode || res.status}`);
        return {
          ok: false,
          pollingIntervalMillis: Math.max(15000, res.pollingIntervalMillis || 15000),
          newComments: 0,
          newVotes: 0,
          errorCode: res.errorCode,
          reason: res.reason,
        };
      }

      setLastSyncTimeLabel(nowTimeStr);
      const isBaselineFetch = ytFirstFetchDoneForChatRef.current !== opts.chatId;
      if (isBaselineFetch) {
        ytFirstFetchDoneForChatRef.current = opts.chatId;
      }

      if (res.nextPageToken) {
        ytPageTokenRef.current = res.nextPageToken;
      }

      const deletedIds = new Set(sessionRef.current?.deletedChatMessageIds || []);
      const incomingMsgs = res.messages.filter((m) => !deletedIds.has(m.id));
      let newVotesCount = 0;

      if (incomingMsgs.length > 0) {
        const merged = [...ytChatCacheRef.current, ...incomingMsgs]
          .filter((m, idx, arr) => arr.findIndex((x) => x.id === m.id) === idx && !deletedIds.has(m.id))
          .slice(-50);
        ytChatCacheRef.current = merged;
        setYtCommentsLoadedCount(merged.length);

        await setDoc(doc(db, 'sessions', sessionId, 'chat_feed', 'latest'), {
          messages: merged,
          updatedAt: serverTimestamp(),
        });
      } else {
        setYtCommentsLoadedCount(ytChatCacheRef.current.length);
      }

      // Count A/B/C/D votes ONLY when allowed (Poll ON or Grace Period fetch) and NOT on the very first baseline load
      const shouldCountVotes = opts.allowVoting && opts.pollStartMs > 0 && (!isBaselineFetch || opts.isManual);
      const addedAnswersForGrace: PollAnswer[] = [];

      if (shouldCountVotes && incomingMsgs.length > 0) {
        const cutoffMs = opts.pollStartMs - 1500;
        const mutedList = sessionRef.current?.mutedUsers || [];

        for (const msg of incomingMsgs) {
          if (!msg.parsedOption || !msg.authorChannelId) continue;

          // Ignore pre-poll historical messages (1.5s clock-skew cushion)
          const msgTime = Date.parse(msg.publishedAt);
          if (!Number.isFinite(msgTime) || msgTime < cutoffMs) continue;

          const authorNorm = normalizeHandle(msg.author);
          const safeChanId = msg.authorChannelId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
          if (!safeChanId) continue;

          // Respect muted & blocked users
          if (
            blockedYtHandlesSet.has(authorNorm) ||
            mutedList.includes(safeChanId) ||
            mutedList.includes(msg.author)
          ) {
            continue;
          }

          // Anti-duplicate: skip YT vote if linked portal student already voted on Web
          const linkedUid = ytHandleToUidMap.get(authorNorm);
          if (
            linkedUid &&
            currentAnswersRef.current.some((a) => a.userId === linkedUid && a.source === 'portal')
          ) {
            continue;
          }

          // Unique key yt_{authorChannelId} per question (first valid vote wins)
          const voterKey = `yt_${safeChanId}`;
          const dedupeKey = `${opts.qNo}_${voterKey}`;
          if (ytVotedIdsRef.current.has(dedupeKey)) continue;
          ytVotedIdsRef.current.add(dedupeKey);

          const responseMs = Math.max(50, Math.min(300000, msgTime - opts.pollStartMs));
          const answerId = `q${opts.qNo}_${voterKey}`;
          const answerRef = doc(db, 'sessions', sessionId, 'answers', answerId);
          const existingAns = await getDoc(answerRef);
          if (!existingAns.exists()) {
            const payload: PollAnswer = {
              userId: voterKey,
              displayName: (msg.author || 'YT Viewer').slice(0, 100),
              questionNo: opts.qNo,
              option: msg.parsedOption,
              source: 'yt_chat',
              responseMs,
              submittedAt: serverTimestamp(),
              createdAt: serverTimestamp(),
            };
            await setDoc(answerRef, payload);
            addedAnswersForGrace.push(payload);
            newVotesCount += 1;
            setYtVotesCountedTotal((prev) => prev + 1);
          }
        }
      }

      if (opts.scoreAfterCorrectOpt && addedAnswersForGrace.length > 0) {
        const mergedGrace = [...currentAnswersRef.current, ...addedAnswersForGrace];
        await scoreYtVotersForQuestion(opts.scoreAfterCorrectOpt, opts.qNo, mergedGrace);
      }

      setYtPollStatus(
        opts.allowVoting
          ? `Active · ${incomingMsgs.length} new (${newVotesCount} votes)`
          : `Mirroring · ${incomingMsgs.length} new`
      );

      return {
        ok: true,
        pollingIntervalMillis: res.pollingIntervalMillis,
        newComments: incomingMsgs.length,
        newVotes: newVotesCount,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live chat fetch failed';
      setYtPollStatus('Error');
      return {
        ok: false,
        pollingIntervalMillis: 15000,
        newComments: 0,
        newVotes: 0,
        errorCode: 'exception',
        reason: msg,
      };
    } finally {
      ytPollingInFlightRef.current = false;
    }
  };

  // Schedule ONE final 9-second Grace Period fetch after poll timer ends so last-second YT comments count
  const scheduleGraceFetchForClosedPoll = (qNo: number, pollStartMs: number, chosenCorrect: string) => {
    if (ytGraceTimerRef.current) {
      window.clearTimeout(ytGraceTimerRef.current);
      ytGraceTimerRef.current = null;
    }
    const cleanKey = sanitizeApiKey(youtubeApiKey);
    const chatId = ytActiveChatIdRef.current;
    if (!cleanKey || !chatId || ytApiPausedReason) return;

    setYtPollStatus('9s Grace Fetch scheduled...');
    ytGraceTimerRef.current = window.setTimeout(() => {
      ytGraceTimerRef.current = null;
      void runSingleYtChatFetch({
        chatId,
        apiKey: cleanKey,
        allowVoting: true,
        qNo,
        pollStartMs,
        scoreAfterCorrectOpt: chosenCorrect,
      });
    }, 9000);
  };

  useEffect(() => {
    return () => {
      if (ytGraceTimerRef.current) {
        window.clearTimeout(ytGraceTimerRef.current);
        ytGraceTimerRef.current = null;
      }
    };
  }, []);

  // Single-Poller SCHEDULED -> Auto-LIVE Watcher (direct HTTPS videos.list every 20s)
  useEffect(() => {
    const vid = session?.videoId || extractedVideoId;
    const cleanKey = sanitizeApiKey(youtubeApiKey);
    if (session?.sessionStatus !== 'scheduled' || !vid || !cleanKey || ytApiPausedReason) {
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;

    const checkBroadcastLive = async () => {
      const info = await resolveAndSaveVideoLiveChat(vid, cleanKey);
      if (cancelled) return;

      if (!info.ok) {
        if (
          info.errorCode &&
          ['quotaExceeded', 'forbidden', 'ipRefererBlocked', 'keyInvalid', 'accessNotConfigured'].includes(
            info.errorCode
          )
        ) {
          setYtApiPausedReason(info.reason || info.errorCode);
          return;
        }
      } else if (info.broadcast === 'live') {
        await updateDoc(doc(db, 'sessions', sessionId), {
          sessionStatus: 'live',
          liveStartedAtMs: Date.now(),
          activeLiveChatId: info.chatId,
          liveBroadcastContent: 'live',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        setLiveStatusFeedback(
          info.chatId
            ? `YouTube stream went LIVE (${vid})! YT Chat Connected automatically.`
            : `YouTube stream went LIVE (${vid}), but Live Chat is disabled on this video.`
        );
        return;
      }

      if (!cancelled) {
        timerId = window.setTimeout(checkBroadcastLive, 20000);
      }
    };

    void checkBroadcastLive();
    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [session?.sessionStatus, session?.videoId, extractedVideoId, youtubeApiKey, ytApiPausedReason, sessionId]);

  // Sequential setTimeout YouTube Live Chat Poller (Owner-only single poller, NEVER overlapping setInterval)
  useEffect(() => {
    const vid = session?.videoId || extractedVideoId;
    const cleanKey = sanitizeApiKey(youtubeApiKey);
    const isLive = session?.sessionStatus === 'live';
    const isPollOn = Boolean(session?.isPollActive);

    if (!isLive || !vid || !cleanKey) {
      setYtPollStatus(
        isLive
          ? cleanKey
            ? 'No Video Linked'
            : 'Portal Chat Active (No YT API Key)'
          : session?.sessionStatus === 'scheduled'
            ? 'Scheduled (Auto-checking every 20s)'
            : 'Offline / Idle'
      );
      return;
    }

    if (ytApiPausedReason) {
      setYtPollStatus('YT API Paused (Portal Poll Active)');
      return;
    }

    if (!isPollOn && !mirrorDuringPollOff) {
      setYtPollStatus('Paused during Poll OFF (Quota Saver)');
      return;
    }

    let cancelled = false;
    let timeoutId: number | null = null;

    const loop = async () => {
      if (cancelled) return;
      let chatId = ytActiveChatIdRef.current;

      if (!chatId) {
        const resolved = await resolveAndSaveVideoLiveChat(vid, cleanKey);
        if (cancelled) return;
        if (!resolved.ok) {
          if (
            resolved.errorCode &&
            ['quotaExceeded', 'forbidden', 'ipRefererBlocked', 'keyInvalid', 'accessNotConfigured'].includes(
              resolved.errorCode
            )
          ) {
            setYtApiPausedReason(resolved.reason || resolved.errorCode);
            return;
          }
          setYtPollStatus(resolved.reason || 'Waiting for activeLiveChatId');
          timeoutId = window.setTimeout(loop, 20000);
          return;
        }
        if (!resolved.chatId) {
          setYtPollStatus(
            resolved.broadcast === 'live'
              ? 'Live Chat disabled/unavailable'
              : resolved.broadcast === 'upcoming'
                ? 'Scheduled (Auto-checking every 20s)'
                : 'Video is not currently LIVE'
          );
          if (resolved.broadcast === 'upcoming') {
            timeoutId = window.setTimeout(loop, 20000);
          }
          return;
        }
        chatId = resolved.chatId;
      }

      const pollStartMs =
        getTimestampMs(sessionRef.current?.pollStartedAt) || sessionRef.current?.pollStartedAtMs || 0;
      const outcome = await runSingleYtChatFetch({
        chatId,
        apiKey: cleanKey,
        allowVoting: Boolean(sessionRef.current?.isPollActive),
        qNo: sessionRef.current?.currentQuestionNo || currentQ,
        pollStartMs,
      });

      if (cancelled || !outcome.ok) return;

      const minFloorMs = sessionRef.current?.isPollActive ? ytPollIntervalSec * 1000 : 16000;
      const nextDelayMs = Math.max(minFloorMs, outcome.pollingIntervalMillis || minFloorMs);
      timeoutId = window.setTimeout(loop, nextDelayMs);
    };

    void loop();
    return () => {
      cancelled = true;
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [
    session?.sessionStatus,
    session?.isPollActive,
    session?.videoId,
    extractedVideoId,
    youtubeApiKey,
    ytApiPausedReason,
    ytPollIntervalSec,
    mirrorDuringPollOff,
    currentQ,
    sessionId,
  ]);

  const handleUpdateSessionField = async (patch: Record<string, unknown>) => {
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sessions/${sessionId}`);
    }
  };

  // ONE-LINK SCHEDULE CLASS (WAITING ROOM + AUTO-LIVE WATCHER)
  const handleScheduleClass = async () => {
    const vid = extractVideoId(activeVideoInput);
    if (!vid) {
      setLiveStatusFeedback('Please paste a valid YouTube Video URL or 11-character Video ID first.');
      return;
    }
    setLiveActionLoading(true);
    setLiveStatusFeedback(null);
    try {
      const cleanTitle = sessionTitle.trim() || 'P.K. THE ENGLISH HUB — Live MCQ Class';
      const cleanDesc =
        videoDescription.trim() || 'Free live English MCQ & Grammar Poll Session. रटो नहीं, सीखो!';

      await updateDoc(doc(db, 'sessions', sessionId), {
        sessionStatus: 'scheduled',
        videoId: vid,
        title: cleanTitle.slice(0, 140),
        videoTitle: cleanTitle.slice(0, 200),
        videoDescription: cleanDesc.slice(0, 5000),
        scheduleText: scheduleText.trim().slice(0, 300),
        pinnedAnnouncement: announcementInput.trim().slice(0, 300),
        ytChatPollIntervalSec: ytPollIntervalSec,
        mirrorChatDuringPollOff: mirrorDuringPollOff,
        isPollActive: false,
        showResult: false,
        updatedAt: serverTimestamp(),
      });

      await setDoc(
        doc(db, 'portal_config', 'channel'),
        {
          channelTitle: channel.channelTitle || 'P.K. THE ENGLISH HUB',
          channelHandle: channel.channelHandle || '@pktheenglishhub',
          channelUrl: channelInput.trim() || channel.channelUrl || 'https://www.youtube.com/@pktheenglishhub',
          activeVideoId: vid,
          activeSessionId: sessionId,
          syncMode: channel.syncMode || 'manual',
          liveVideos: [],
          latestVideos: [],
          shorts: [],
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      let extraNote = '';
      if (sanitizeApiKey(youtubeApiKey)) {
        const info = await resolveAndSaveVideoLiveChat(vid, youtubeApiKey);
        if (!info.ok) {
          extraNote = ` (YT API note: ${info.reason || 'could not check chat ID'})`;
        } else if (info.chatId) {
          extraNote = ' · YT Chat Connected!';
        } else if (info.broadcast === 'upcoming') {
          extraNote = ' · Scheduled (auto-checking every 20s for LIVE).';
        }
      }

      setLiveStatusFeedback(
        sanitizeApiKey(youtubeApiKey)
          ? `SCHEDULED (${vid})! Waiting Room & Portal Chat are live.${extraNote}`
          : `SCHEDULED (${vid})! Waiting Room & Portal Chat are live. Click Start Live Class when stream begins.`
      );
    } catch (err) {
      setLiveStatusFeedback(err instanceof Error ? err.message : 'Failed to schedule class.');
    } finally {
      setLiveActionLoading(false);
    }
  };

  // ONE-LINK START LIVE CLASS (Zero API key required; auto-fetches activeLiveChatId when key exists)
  const handleStartLiveClass = async () => {
    const vid = extractVideoId(activeVideoInput);
    if (!vid) {
      setLiveStatusFeedback('Please paste a valid YouTube Video URL or 11-character Video ID first.');
      return;
    }
    setLiveActionLoading(true);
    setLiveStatusFeedback(null);
    setYtApiPausedReason(null);
    try {
      const cleanTitle = sessionTitle.trim() || 'P.K. THE ENGLISH HUB — Live MCQ Class';
      const cleanDesc =
        videoDescription.trim() || 'Free live English MCQ & Grammar Poll Session. रटो नहीं, सीखो!';

      await updateDoc(doc(db, 'sessions', sessionId), {
        sessionStatus: 'live',
        liveStartedAtMs: Date.now(),
        videoId: vid,
        title: cleanTitle.slice(0, 140),
        videoTitle: cleanTitle.slice(0, 200),
        videoDescription: cleanDesc.slice(0, 5000),
        scheduleText: scheduleText.trim().slice(0, 300),
        pinnedAnnouncement: announcementInput.trim().slice(0, 300),
        ytChatPollIntervalSec: ytPollIntervalSec,
        mirrorChatDuringPollOff: mirrorDuringPollOff,
        isPollActive: false,
        showResult: false,
        updatedAt: serverTimestamp(),
      });

      await setDoc(
        doc(db, 'portal_config', 'channel'),
        {
          channelTitle: channel.channelTitle || 'P.K. THE ENGLISH HUB',
          channelHandle: channel.channelHandle || '@pktheenglishhub',
          channelUrl: channelInput.trim() || channel.channelUrl || 'https://www.youtube.com/@pktheenglishhub',
          activeVideoId: vid,
          activeSessionId: sessionId,
          syncMode: channel.syncMode || 'manual',
          liveVideos: [],
          latestVideos: [],
          shorts: [],
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      let chatNote = '';
      if (sanitizeApiKey(youtubeApiKey)) {
        const info = await resolveAndSaveVideoLiveChat(vid, youtubeApiKey);
        if (!info.ok) {
          chatNote = ` · YT Chat check warning: ${info.reason}`;
        } else if (info.chatId) {
          chatNote = ' · YT Chat Connected!';
        } else if (info.broadcast === 'live') {
          chatNote = ' · Live Chat disabled/unavailable on this YouTube video.';
        } else {
          chatNote = ' · Video is not currently LIVE (no active chat).';
        }
      }

      setLiveStatusFeedback(
        `LIVE CLASS ON (${vid})! Video, Live Chat & Pinned Notice are live for all students.${chatNote}`
      );
    } catch (err) {
      setLiveStatusFeedback(err instanceof Error ? err.message : 'Failed to start live class.');
    } finally {
      setLiveActionLoading(false);
    }
  };

  // END LIVE CLASS & AUTO-SAVE AS RECORDED IN CLASS HISTORY
  const handleEndLiveAndSaveHistory = async () => {
    setLiveActionLoading(true);
    setLiveStatusFeedback(null);
    try {
      const vid = session?.videoId || extractVideoId(activeVideoInput);
      const cleanTitle = sessionTitle.trim() || session?.title || 'Live English MCQ Class';
      const cleanDesc = videoDescription.trim() || session?.videoDescription || '';
      const statsList = Object.values(session?.questionStats || {}) as QuestionAccuracyStat[];
      const missed = statsList.filter((s) => s.totalVotes > 0 && s.accuracyPct < 40).slice(0, 20);
      const nowIso = new Date().toISOString();
      const startedIso = session?.liveStartedAtMs
        ? new Date(session.liveStartedAtMs).toISOString()
        : nowIso;
      const thumbUrl = vid ? getYouTubeThumbnailUrl(vid) : '';
      const topThree = leaderboard.slice(0, 3).map((e) => ({ name: e.displayName, points: e.totalPoints }));

      const histId = `hist_${Date.now()}`;
      const recordPayload: Omit<ClassHistoryRecord, 'id'> = {
        title: cleanTitle.slice(0, 140),
        videoId: vid || '',
        thumbnailUrl: thumbUrl,
        description: cleanDesc.slice(0, 5000),
        status: 'recorded',
        startedAtIso: startedIso,
        savedAtIso: nowIso,
        totalQuestions: Math.max(0, currentQ),
        participantCount: leaderboard.length,
        topThree,
        missedQuestions: missed,
        savedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'class_history', histId), recordPayload);

      await updateDoc(doc(db, 'sessions', sessionId), {
        sessionStatus: 'recorded',
        isPollActive: false,
        showResult: false,
        updatedAt: serverTimestamp(),
      });

      const localRecord: ClassHistoryRecord = {
        ...recordPayload,
        id: histId,
        savedAt: nowIso,
      };
      onSyncLocalHistory?.([localRecord, ...classHistory.filter((c) => c.id !== histId)]);

      setLiveStatusFeedback(
        'Live Class ended & permanently saved to Live Class History as Recorded (all polls disabled on replay).'
      );
    } catch (err) {
      setLiveStatusFeedback(err instanceof Error ? err.message : 'Failed to end live class.');
    } finally {
      setLiveActionLoading(false);
    }
  };

  // Direct Client-Side Save & Verify Advanced Settings (ZERO /api proxy calls — works on static Netlify!)
  const handleSyncChannel = async () => {
    setSyncLoading(true);
    setSyncFeedback(null);
    setYtApiPausedReason(null);

    const cleanKey = sanitizeApiKey(youtubeApiKey);
    const sanitizedTarget = sanitizeChannelInput(channelInput);

    try {
      // Save locally first so settings persist even offline
      saveLocalYtSettings({
        youtubeApiKey: cleanKey,
        channelInput: sanitizedTarget?.canonicalUrl || channelInput.trim(),
        ytPollIntervalSec,
        mirrorDuringPollOff,
      });

      // Save Owner-only secrets & poll speed to Firestore
      await setDoc(
        doc(db, 'portal_config', 'admin_secrets'),
        {
          youtubeApiKey: cleanKey,
          chatPollIntervalMs: ytPollIntervalSec * 1000,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await updateDoc(doc(db, 'sessions', sessionId), {
        ytChatPollIntervalSec: ytPollIntervalSec,
        mirrorChatDuringPollOff: mirrorDuringPollOff,
        updatedAt: serverTimestamp(),
      }).catch(() => {});

      if (!cleanKey) {
        if (sanitizedTarget) {
          await setDoc(
            doc(db, 'portal_config', 'channel'),
            {
              channelTitle: channel.channelTitle || 'P.K. THE ENGLISH HUB',
              channelHandle: sanitizedTarget.displayHandle,
              channelUrl: sanitizedTarget.canonicalUrl,
              activeVideoId: extractVideoId(activeVideoInput) || channel.activeVideoId || '',
              activeSessionId: sessionId,
              syncMode: 'manual',
              liveVideos: [],
              latestVideos: [],
              shorts: [],
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
        setSyncFeedback({
          tone: 'warn',
          text: 'Saved channel handle & poll settings (no API key entered — YT Chat auto-fetch is OFF).',
        });
        return;
      }

      // Directly verify API key + sanitized channel handle against Google YouTube Data API v3
      const validation = await validateChannelDirect(channelInput, cleanKey);
      setQuotaUsedToday(addTodayYtQuota(validation.quotaUnits));

      if (!validation.ok || !validation.channel) {
        setSyncFeedback({
          tone: 'error',
          text: validation.reason || `Verification failed (HTTP ${validation.status}).`,
        });
        return;
      }

      const ch = validation.channel;
      setChannelInput(ch.channelUrl);
      saveLocalYtSettings({
        youtubeApiKey: cleanKey,
        channelInput: ch.channelUrl,
        ytPollIntervalSec,
        mirrorDuringPollOff,
      });

      await setDoc(
        doc(db, 'portal_config', 'channel'),
        {
          channelId: ch.channelId,
          channelTitle: ch.channelTitle,
          channelHandle: ch.channelHandle,
          channelUrl: ch.channelUrl,
          avatarUrl: ch.avatarUrl,
          subscriberCount: channel.subscriberCount || 'Free Live Quiz Portal',
          activeVideoId: extractVideoId(activeVideoInput) || channel.activeVideoId || '',
          activeSessionId: sessionId,
          syncMode: 'api',
          liveVideos: [],
          latestVideos: [],
          shorts: [],
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // Immediately inspect active video link for activeLiveChatId if present
      const vid = extractVideoId(activeVideoInput) || session?.videoId || '';
      let chatStatusSuffix = '';
      if (vid) {
        const vidInfo = await resolveAndSaveVideoLiveChat(vid, cleanKey);
        if (!vidInfo.ok) {
          chatStatusSuffix = ` Video check warning: ${vidInfo.reason}`;
        } else if (vidInfo.chatId) {
          chatStatusSuffix = ` · YT Chat Connected (${vidInfo.chatId.slice(0, 8)}...${vidInfo.chatId.slice(-4)})`;
        } else if (vidInfo.broadcast === 'upcoming') {
          chatStatusSuffix = ' · Video is Scheduled (auto-checking every 20s for LIVE).';
        } else if (vidInfo.broadcast === 'live') {
          chatStatusSuffix = ' · Live Chat disabled/unavailable on this video.';
        } else {
          chatStatusSuffix = ' · Video is not currently LIVE (no active chat).';
        }
      }

      setSyncFeedback({
        tone: 'ok',
        text: `Verified & saved! Channel: ${ch.channelTitle} (${ch.channelHandle})${chatStatusSuffix}`,
      });
    } catch (err) {
      setSyncFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to save or verify YouTube API settings.',
      });
    } finally {
      setSyncLoading(false);
    }
  };

  // One-Click Diagnostics: Manually run videos.list -> liveChat/messages.list immediately
  const handleFetchCommentsNow = async () => {
    const cleanKey = sanitizeApiKey(youtubeApiKey);
    const vid = extractVideoId(activeVideoInput) || session?.videoId || '';
    if (!cleanKey) {
      setManualFetchFeedback({
        tone: 'error',
        text: 'Missing API Key. Paste your YouTube Data API v3 key above and click Save Advanced Settings first.',
      });
      return;
    }
    if (!vid) {
      setManualFetchFeedback({
        tone: 'error',
        text: 'Missing YouTube Video ID. Paste a YouTube Live URL or 11-character ID at the top first.',
      });
      return;
    }

    setManualFetchLoading(true);
    setManualFetchFeedback(null);
    setYtApiPausedReason(null);

    try {
      const vidInfo = await resolveAndSaveVideoLiveChat(vid, cleanKey);
      if (!vidInfo.ok) {
        setManualFetchFeedback({
          tone: 'error',
          text: `videos.list failed — ${vidInfo.reason}`,
        });
        return;
      }

      if (!vidInfo.chatId) {
        setManualFetchFeedback({
          tone: 'warn',
          text:
            vidInfo.broadcast === 'upcoming'
              ? 'Scheduled (Auto-checking every 20s for LIVE) — No activeLiveChatId yet.'
              : vidInfo.broadcast === 'live'
                ? 'Live Chat disabled/unavailable on this YouTube video.'
                : 'Video is not currently LIVE (no active chat).',
        });
        return;
      }

      const pollStartMs = getTimestampMs(session?.pollStartedAt) || session?.pollStartedAtMs || 0;
      const chatRes = await runSingleYtChatFetch({
        chatId: vidInfo.chatId,
        apiKey: cleanKey,
        allowVoting: Boolean(session?.isPollActive),
        qNo: currentQ,
        pollStartMs,
        isManual: true,
      });

      if (!chatRes.ok) {
        setManualFetchFeedback({
          tone: 'error',
          text: `liveChat/messages.list failed — ${chatRes.reason}`,
        });
        return;
      }

      setManualFetchFeedback({
        tone: 'ok',
        text: `Fetched ${chatRes.newComments} new real YT comment(s) · Total loaded: ${ytChatCacheRef.current.length} · Votes counted this fetch: ${chatRes.newVotes}.`,
      });
    } catch (err) {
      setManualFetchFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Manual fetch failed.',
      });
    } finally {
      setManualFetchLoading(false);
    }
  };

  // Poll Actions (automatically ensure sessionStatus === 'live' + serverTimestamp for Fastest Finger)
  const handleStartPoll = () =>
    handleUpdateSessionField({
      sessionStatus: 'live',
      liveStartedAtMs: session?.liveStartedAtMs || Date.now(),
      isPollActive: true,
      showResult: false,
      revealedCorrectOption: '',
      podiumVisible: false,
      explanationPopup: '',
      pollStartedAt: serverTimestamp(),
      pollStartedAtMs: Date.now(),
      questionPrompt: questionPrompt.trim().slice(0, 400),
    });

  const handleStopPoll = async () => {
    const chosenCorrect = (
      session?.questionFormat === 'mcq' || !session?.questionFormat
        ? activeKeyEntry?.correctOption || manualCorrectText
        : manualCorrectText
    ).toUpperCase();

    const correctVotes = currentAnswers.filter(
      (a) =>
        a.option.toUpperCase() === chosenCorrect ||
        (a.textAnswer || '').trim().toLowerCase() === chosenCorrect.toLowerCase() ||
        (a.selectedOptions || []).join(',') === chosenCorrect
    ).length;
    const totalVotes = currentAnswers.length;
    const accuracyPct = totalVotes > 0 ? Math.round((correctVotes / totalVotes) * 100) : 0;

    await handleUpdateSessionField({
      isPollActive: false,
      showResult: true,
      revealedCorrectOption: chosenCorrect,
      questionStats: {
        ...(session?.questionStats || {}),
        [String(currentQ)]: {
          questionNo: currentQ,
          prompt: session?.questionPrompt || `Question ${currentQ}`,
          totalVotes,
          correctVotes,
          accuracyPct,
        },
      },
    });

    await scoreYtVotersForQuestion(chosenCorrect, currentQ, currentAnswers);
    scheduleGraceFetchForClosedPoll(currentQ, startedAt, chosenCorrect);
  };

  const handleOneTapRePoll = async () => {
    const ansSnap = await getDocs(
      query(
        collection(db, 'sessions', sessionId, 'answers'),
        where('questionNo', '==', currentQ),
        limit(500)
      )
    );
    const batch = writeBatch(db);
    ansSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    await handleUpdateSessionField({
      sessionStatus: 'live',
      liveStartedAtMs: session?.liveStartedAtMs || Date.now(),
      isPollActive: true,
      showResult: false,
      revealedCorrectOption: '',
      pollStartedAt: serverTimestamp(),
      pollStartedAtMs: Date.now(),
      counts: { A: 0, B: 0, C: 0, D: 0, TRUE: 0, FALSE: 0, portal: 0, ytChat: 0, total: 0 },
      fastestResponders: [],
    });
  };

  const handlePrevQuestion = () => {
    if (currentQ <= 1) return;
    setQuestionPrompt('');
    handleUpdateSessionField({
      isPollActive: false,
      currentQuestionNo: currentQ - 1,
      pollStartedAtMs: 0,
      showResult: false,
      revealedCorrectOption: '',
      questionPrompt: '',
      explanationPopup: '',
      counts: { A: 0, B: 0, C: 0, D: 0, TRUE: 0, FALSE: 0, portal: 0, ytChat: 0, total: 0 },
      fastestResponders: [],
    });
  };

  const handleNextQuestion = () => {
    setQuestionPrompt('');
    handleUpdateSessionField({
      isPollActive: false,
      currentQuestionNo: currentQ + 1,
      pollStartedAtMs: 0,
      showResult: false,
      revealedCorrectOption: '',
      questionPrompt: '',
      explanationPopup: '',
      counts: { A: 0, B: 0, C: 0, D: 0, TRUE: 0, FALSE: 0, portal: 0, ytChat: 0, total: 0 },
      fastestResponders: [],
    });
  };

  const handleResetCurrentPoll = async () => {
    const ansSnap = await getDocs(
      query(
        collection(db, 'sessions', sessionId, 'answers'),
        where('questionNo', '==', currentQ),
        limit(500)
      )
    );
    const batch = writeBatch(db);
    ansSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    await handleUpdateSessionField({
      isPollActive: false,
      pollStartedAtMs: 0,
      showResult: false,
      revealedCorrectOption: '',
      counts: { A: 0, B: 0, C: 0, D: 0, TRUE: 0, FALSE: 0, portal: 0, ytChat: 0, total: 0 },
      fastestResponders: [],
    });
  };

  const handleRevealPodium = () => {
    playCorrectSound(false);
    launchConfetti();
    handleUpdateSessionField({
      podiumVisible: true,
      confettiNonce: (session?.confettiNonce || 0) + 1,
    });
  };

  const handleSaveClassHistory = async () => {
    const vid = session?.videoId || extractedVideoId;
    const statsList = Object.values(session?.questionStats || {}) as QuestionAccuracyStat[];
    const missed = statsList.filter((s) => s.totalVotes > 0 && s.accuracyPct < 40).slice(0, 20);
    const nowIso = new Date().toISOString();
    const histId = `hist_${Date.now()}`;
    const payload: Omit<ClassHistoryRecord, 'id'> = {
      title: (session?.title || sessionTitle || 'Recorded Class').slice(0, 140),
      videoId: vid || '',
      thumbnailUrl: vid ? getYouTubeThumbnailUrl(vid) : '',
      description: (session?.videoDescription || videoDescription || '').slice(0, 5000),
      status: 'recorded',
      startedAtIso: session?.liveStartedAtMs ? new Date(session.liveStartedAtMs).toISOString() : nowIso,
      savedAtIso: nowIso,
      totalQuestions: currentQ,
      participantCount: leaderboard.length,
      topThree: leaderboard.slice(0, 3).map((e) => ({ name: e.displayName, points: e.totalPoints })),
      missedQuestions: missed,
      savedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'class_history', histId), payload);
    onSyncLocalHistory?.([{ ...payload, id: histId, savedAt: nowIso }, ...classHistory]);
    setHistoryFeedback('Saved class & leaderboard permanently to Live Class History!');
  };

  const handleExportPdfReport = () => {
    const docPdf = new jsPDF();
    docPdf.setFontSize(16);
    docPdf.text('P.K. THE ENGLISH HUB POLL — Class Report', 14, 20);
    docPdf.setFontSize(10);
    docPdf.text(`Session: ${session?.title || 'Live Quiz'}`, 14, 28);
    docPdf.text(`Total Participants: ${leaderboard.length} | Questions: ${currentQ}`, 14, 34);
    let y = 46;
    docPdf.text('Top Performers:', 14, y);
    y += 7;
    leaderboard.slice(0, 20).forEach((entry, idx) => {
      docPdf.text(
        `${idx + 1}. ${entry.displayName} — ${entry.totalPoints} PTS (${entry.correctCount}/${entry.answeredCount}, ${formatSeconds(entry.avgResponseMs)})`,
        14,
        y
      );
      y += 6;
    });
    docPdf.save('pk_english_hub_session_report.pdf');
  };

  const handleDeleteLeaderboardRow = async (uid: string, name: string) => {
    if (!window.confirm(`Remove "${name}" from the Leaderboard?`)) return;
    await deleteDoc(doc(db, 'sessions', sessionId, 'leaderboard', uid));
    setHistoryFeedback(`Removed ${name} from leaderboard.`);
  };

  const handleClearEntireLeaderboard = async () => {
    if (!window.confirm('Reset and clear the ENTIRE Leaderboard? All current rankings will be deleted.')) return;
    const lbSnap = await getDocs(query(collection(db, 'sessions', sessionId, 'leaderboard'), limit(500)));
    const batch = writeBatch(db);
    lbSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    setHistoryFeedback('Entire leaderboard cleared cleanly.');
  };

  const handleResetFullSession = async () => {
    if (!window.confirm('Reset entire live session (answers, leaderboard, doubts, and question counter)?')) return;
    const [ansSnap, lbSnap, doubtsSnap] = await Promise.all([
      getDocs(query(collection(db, 'sessions', sessionId, 'answers'), limit(500))),
      getDocs(query(collection(db, 'sessions', sessionId, 'leaderboard'), limit(500))),
      getDocs(query(collection(db, 'sessions', sessionId, 'doubts'), limit(200))),
    ]);
    const batch = writeBatch(db);
    ansSnap.docs.forEach((d) => batch.delete(d.ref));
    lbSnap.docs.forEach((d) => batch.delete(d.ref));
    doubtsSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    await handleUpdateSessionField({
      isPollActive: false,
      currentQuestionNo: 1,
      pollStartedAtMs: 0,
      showResult: false,
      revealedCorrectOption: '',
      podiumVisible: false,
      questionStats: {},
      counts: { A: 0, B: 0, C: 0, D: 0, TRUE: 0, FALSE: 0, portal: 0, ytChat: 0, total: 0 },
      fastestResponders: [],
    });
    setHistoryFeedback('Full session reset to Question 1.');
  };

  // Registered Students Actions (Block/Unblock, Points Adjuster, Delete)
  const handleToggleBlockStudent = async (student: RegisteredStudent) => {
    if (student.uid === user?.uid) {
      setStudentFeedback('Owner account cannot be blocked.');
      return;
    }
    const nextStatus = student.status === 'blocked' ? 'active' : 'blocked';
    const reason =
      nextStatus === 'blocked'
        ? adjustReasonByUid[student.uid]?.trim() || 'Access Restricted — Contact P.K. Sir.'
        : '';
    await updateDoc(doc(db, 'users', student.uid), {
      status: nextStatus,
      blockedReason: reason,
      updatedAt: serverTimestamp(),
    });
    setStudentFeedback(
      nextStatus === 'blocked'
        ? `Blocked ${student.displayName} from Live Quiz & Chat.`
        : `Unblocked ${student.displayName} (Active).`
    );
  };

  const handleAdjustStudentPoints = async (student: RegisteredStudent, delta: number) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const currentLb = leaderboardByUid.get(student.uid)?.entry;
    const currentPts = currentLb?.totalPoints ?? 0;
    let nextPoints = currentPts + delta;
    if (minZeroFloor && nextPoints < 0) nextPoints = 0;
    nextPoints = Math.max(-10000, Math.min(1000000, nextPoints));

    const reasonText = (
      adjustReasonByUid[student.uid]?.trim() ||
      `Owner adjustment (${delta > 0 ? `+${delta}` : delta} PTS)`
    ).slice(0, 200);

    const lbRef = doc(db, 'sessions', sessionId, 'leaderboard', student.uid);
    if (currentLb) {
      await updateDoc(lbRef, {
        totalPoints: nextPoints,
        lastAdjustReason: reasonText,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(lbRef, {
        userId: student.uid,
        displayName: (student.displayName || 'Student').slice(0, 100),
        photoURL: student.photoURL || '',
        totalPoints: nextPoints,
        correctCount: 0,
        answeredCount: 0,
        currentStreak: 0,
        bestStreak: 0,
        avgResponseMs: 0,
        fastestMs: 0,
        lastScoredQuestionNo: 0,
        lastAdjustReason: reasonText,
        updatedAt: serverTimestamp(),
      });
    }

    setStudentFeedback(
      `Updated ${student.displayName}: ${currentPts} → ${nextPoints} PTS (${reasonText})`
    );
  };

  const handleDeleteStudent = async (student: RegisteredStudent) => {
    if (student.uid === user?.uid) {
      setStudentFeedback('Owner account cannot be deleted from here.');
      return;
    }
    if (
      !window.confirm(
        `Permanently delete "${student.displayName}" (${student.email}) and remove their leaderboard score?`
      )
    ) {
      return;
    }
    await Promise.all([
      deleteDoc(doc(db, 'users', student.uid)),
      deleteDoc(doc(db, 'sessions', sessionId, 'leaderboard', student.uid)).catch(() => {}),
    ]);
    setStudentFeedback(`Deleted student ${student.displayName} cleanly.`);
  };

  // Smartboard Slides -> Answer Key sync (never changes currentQuestionNo)
  const persistAnswerKey = (entries: AnswerKeyEntry[]) => {
    try {
      localStorage.setItem(`pk_answer_key_${sessionId}`, JSON.stringify(entries));
    } catch {
      // ignore
    }
    setDoc(doc(db, 'sessions', sessionId, 'answer_key', 'sheet'), {
      entries,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  };

  const handleUpdateSlides = (nextSlides: SmartboardSlide[]) => {
    setSlides(nextSlides);
    setAnswerKeyEntries((prev) => {
      const merged: AnswerKeyEntry[] = nextSlides.map((s) => {
        const existing = prev.find((e) => e.pageNumber === s.pageNumber);
        return (
          existing || {
            pageNumber: s.pageNumber,
            title: s.title,
            isSkipped: false,
            questionNo: null,
            correctOption: 'A',
          }
        );
      });
      const rec = recalculateQuestionNumbers(merged);
      persistAnswerKey(rec);
      return rec;
    });
  };

  const handleCsvQuestionUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const txt = await file.text();
    let parsed: QuestionBankItem[] = [];
    if (file.name.toLowerCase().endsWith('.json')) {
      try {
        parsed = JSON.parse(txt) as QuestionBankItem[];
      } catch {
        parsed = [];
      }
    } else {
      parsed = parseQuestionBankCsv(txt);
    }
    if (parsed.length > 0) {
      setQuestionBank(parsed);
      await setDoc(doc(db, 'sessions', sessionId, 'question_bank', 'items'), {
        items: parsed.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    }
    e.target.value = '';
  };

  const handleLaunchBankItem = (item: QuestionBankItem) => {
    setQuestionPrompt(item.prompt);
    setManualCorrectText(item.correctAnswer);
    handleUpdateSessionField({
      sessionStatus: 'live',
      liveStartedAtMs: session?.liveStartedAtMs || Date.now(),
      currentQuestionNo: item.questionNo,
      questionFormat: item.format,
      questionPrompt: item.prompt.slice(0, 400),
      isPollActive: true,
      showResult: false,
      revealedCorrectOption: '',
      pollStartedAt: serverTimestamp(),
      pollStartedAtMs: Date.now(),
    });
  };

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (studentStatusFilter !== 'all' && s.status !== studentStatusFilter) return false;
      if (!q) return true;
      return (
        (s.displayName || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q)
      );
    });
  }, [students, studentSearch, studentStatusFilter]);

  const raisedHandsCount = doubts.filter((d) => d.type === 'raise_hand' && !d.resolved).length;
  const openDoubts = doubts.filter((d) => d.type === 'doubt' && !d.resolved);
  const missedQuestions = (Object.values(session?.questionStats || {}) as QuestionAccuracyStat[]).filter(
    (s) => s.totalVotes > 0 && s.accuracyPct < 40
  );
  const isLiveNow = session?.sessionStatus === 'live';
  const isScheduled = session?.sessionStatus === 'scheduled';

  return (
    <div className="w-full space-y-4 pb-20 lg:pb-8">
      {/* Top Studio Header */}
      <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExitToStudent}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Student View
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-extrabold text-amber-600 dark:text-[#F5B942]">
                Owner Studio & Infinite Smartboard
              </h1>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                  isLiveNow
                    ? 'bg-[#EF4444] text-white'
                    : isScheduled
                      ? 'bg-[#F5B942] text-[#0B1220]'
                      : 'bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-slate-500 dark:text-slate-300'
                }`}
              >
                {isLiveNow ? 'LIVE ON AIR' : isScheduled ? 'SCHEDULED · WAITING' : 'OFFLINE / IDLE'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Verified Owner: {user?.email}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-[#0B1220] border border-amber-300 dark:border-[#253553] text-xs font-extrabold text-amber-700 dark:text-[#F5B942] inline-flex items-center gap-1.5 tabular-nums">
            <Hand className="w-3.5 h-3.5" />
            {raisedHandsCount} Hands
          </span>
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold text-[#F5B942] inline-flex items-center gap-1 cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            Config
          </button>
        </div>
      </div>

      {/* 6 Top Owner Navigation Tabs */}
      <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-1.5 gap-1.5">
        {[
          { id: 'controls' as const, label: 'One-Link Live Setup', icon: Sliders },
          { id: 'smartboard' as const, label: 'Smartboard (Fullscreen)', icon: PenTool },
          { id: 'answer_key' as const, label: 'Q-Bank & Key', icon: KeyRound },
          { id: 'analytics' as const, label: 'Analytics & LB', icon: BarChart3 },
          { id: 'students' as const, label: `Students (${students.length})`, icon: Users },
          { id: 'moderation' as const, label: `Doubts (${openDoubts.length})`, icon: ShieldAlert },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#F5B942] text-[#0B1220]'
                  : 'bg-slate-100 dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-Blocking YouTube API Warning Banner (Owner-only; Portal Chat & Website Poll never stop) */}
      {ytApiPausedReason && (
        <div className="bg-amber-50 dark:bg-[#131D31] border-2 border-[#F5B942] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-[#F5B942] shrink-0" />
            <div>
              <p className="font-extrabold text-amber-800 dark:text-[#F5B942]">
                YouTube API Sync Notice (Non-Blocking)
              </p>
              <p className="text-[11px] text-slate-700 dark:text-slate-300">
                {ytApiPausedReason} — Built-in Portal Chat & Website A/B/C/D Polls continue working at 100%.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setYtApiPausedReason(null)}
            className="px-3 py-1.5 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold cursor-pointer"
          >
            Retry / Resume YT Sync
          </button>
        </div>
      )}

      {/* Persistent Poll Controller Bar */}
      <section className="bg-white dark:bg-[#131D31] border-2 border-[#253553] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span
              className={`px-3 py-1 rounded-lg font-extrabold ${
                session?.isPollActive
                  ? 'bg-[#EF4444] text-white'
                  : 'bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-amber-600 dark:text-[#F5B942]'
              }`}
            >
              {session?.isPollActive ? `POLL ON · ${remainingSecCeil}s` : 'POLL: OFF'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#F5B942] text-[#0B1220] font-extrabold tabular-nums">
              Q.{currentQ}
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-bold tabular-nums">
              Slide Page {currentSlidePage} (Decoupled) · {session?.pointsPerQuestion || 50} PTS
            </span>
          </div>

          {/* Question Format + Answer Key Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={session?.questionFormat || 'mcq'}
              onChange={(e) =>
                handleUpdateSessionField({ questionFormat: e.target.value as QuestionFormat })
              }
              className="bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl px-2.5 py-1.5 text-xs font-bold"
            >
              <option value="mcq">MCQ (A/B/C/D)</option>
              <option value="true_false">True / False</option>
              <option value="multi_select">Multi-Select</option>
              <option value="short_text">Short-Text / Numerical</option>
            </select>

            {(session?.questionFormat || 'mcq') === 'mcq' ? (
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-slate-400">Key:</span>
                {OPTIONS.map((opt) => {
                  const selected = (activeKeyEntry?.correctOption || manualCorrectText) === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setManualCorrectText(opt);
                        if (activeKeyEntry) {
                          const updated = answerKeyEntries.map((e) =>
                            e.pageNumber === activeKeyEntry.pageNumber ? { ...e, correctOption: opt } : e
                          );
                          setAnswerKeyEntries(updated);
                          persistAnswerKey(updated);
                        }
                      }}
                      className={`w-7 h-7 rounded-lg text-xs font-extrabold cursor-pointer ${
                        selected
                          ? 'bg-[#10B981] text-[#0B1220]'
                          : 'bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553]'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            ) : (
              <input
                type="text"
                value={manualCorrectText}
                onChange={(e) => setManualCorrectText(e.target.value)}
                placeholder="Correct key (e.g. TRUE or A,C)"
                className="w-36 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold"
              />
            )}
          </div>
        </div>

        {/* Action Buttons + Mode Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#253553]">
          <div className="flex flex-wrap items-center gap-2">
            {!session?.isPollActive ? (
              <button
                type="button"
                onClick={handleStartPoll}
                className="px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-[#0B1220] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                START POLL
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopPoll}
                className="px-4 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                STOP POLL
              </button>
            )}

            <button
              type="button"
              onClick={handleNextQuestion}
              className="px-3.5 py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Next Question
            </button>

            <button
              type="button"
              onClick={handleOneTapRePoll}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Repeat className="w-3.5 h-3.5 text-sky-400" />
              One-Tap Re-Poll
            </button>

            <button
              type="button"
              onClick={handleResetCurrentPoll}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-[#F43F5E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Poll
            </button>

            <button
              type="button"
              onClick={handleRevealPodium}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-[#F5B942] text-[#F5B942] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5" />
              Reveal Podium
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => handleUpdateSessionField({ blindMode: !session?.blindMode })}
              className={`px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                session?.blindMode
                  ? 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]'
                  : 'bg-slate-100 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553]'
              }`}
            >
              Silent Poll: {session?.blindMode ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => handleUpdateSessionField({ negativeMarking: !session?.negativeMarking })}
              className={`px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                session?.negativeMarking
                  ? 'bg-[#EF4444] border-[#EF4444] text-white'
                  : 'bg-slate-100 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553]'
              }`}
            >
              Negative: {session?.negativeMarking ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => handleUpdateSessionField({ streakMultiplier: !session?.streakMultiplier })}
              className={`px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                session?.streakMultiplier
                  ? 'bg-[#10B981] border-[#10B981] text-[#0B1220]'
                  : 'bg-slate-100 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553]'
              }`}
            >
              Streak Bonus: {session?.streakMultiplier ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </section>

      {/* TAB 1: ONE-LINK LIVE SETUP & CONTROLS */}
      {activeTab === 'controls' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: One-Link Live Setup (Zero Forced API Key) */}
          <div className="lg:col-span-7 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold flex items-center gap-2">
                  <Radio className="w-4 h-4 text-[#EF4444]" />
                  One-Link Live Class Setup (No API Key Required)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Paste your YouTube Live link below to go live immediately with Video + Live Chat + Pinned Comment.
                </p>
              </div>
              {extractedVideoId && (
                <span className="px-2.5 py-1 rounded-lg bg-[#10B981] text-[#0B1220] text-[11px] font-extrabold font-mono">
                  ID: {extractedVideoId}
                </span>
              )}
            </div>

            {/* YouTube Link Input + Instant Thumbnail Preview */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
              <div className="sm:col-span-8 space-y-2">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                  YouTube Live Video URL or Video ID
                </label>
                <input
                  type="text"
                  value={activeVideoInput}
                  onChange={(e) => setActiveVideoInput(e.target.value)}
                  placeholder="https://youtube.com/live/... or https://youtu.be/... or 11-char ID"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-medium"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Supports <code className="font-mono">youtube.com/live/ID</code>,{' '}
                  <code className="font-mono">youtu.be/ID</code>, <code className="font-mono">watch?v=ID</code>, or raw ID.
                </p>
              </div>

              <div className="sm:col-span-4">
                {previewThumbUrl ? (
                  <div className="rounded-xl overflow-hidden border border-[#253553] bg-[#0B1220] aspect-video">
                    <img
                      src={previewThumbUrl}
                      alt="YouTube preview thumbnail"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#253553] bg-slate-50 dark:bg-[#0B1220] aspect-video flex items-center justify-center text-[11px] text-slate-400 font-semibold text-center p-2">
                    Thumbnail preview appears here
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                  Class / Session Title
                </label>
                <input
                  type="text"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">Schedule Note</label>
                <input
                  type="text"
                  value={scheduleText}
                  onChange={(e) => setScheduleText(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                Class Description / Notes (Shown below video & saved in History)
              </label>
              <textarea
                rows={2}
                value={videoDescription}
                onChange={(e) => setVideoDescription(e.target.value)}
                placeholder="Topic summary, PDF notes info, or homework instructions..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs resize-none"
              />
            </div>

            {/* Real-Time Pinned Comment / Message Box */}
            <div className="bg-slate-50 dark:bg-[#0B1220] border border-amber-300 dark:border-[#F5B942]/40 rounded-xl p-3 space-y-2">
              <label className="text-xs font-extrabold text-amber-700 dark:text-[#F5B942] flex items-center gap-1.5">
                <Pin className="w-3.5 h-3.5" />
                Pinned Comment / Live Announcement (Updates Live Room instantly)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={announcementInput}
                  onChange={(e) => setAnnouncementInput(e.target.value)}
                  placeholder="e.g., Question 5 tricky hai — dhyan se padho! रटो नहीं, सीखो!"
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateSessionField({ pinnedAnnouncement: announcementInput.trim().slice(0, 300) })
                  }
                  className="px-3.5 py-2 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pin className="w-3.5 h-3.5" />
                  Pin
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnnouncementInput('');
                    handleUpdateSessionField({ pinnedAnnouncement: '' });
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-xs font-bold text-[#F43F5E] inline-flex items-center gap-1 cursor-pointer"
                >
                  <PinOff className="w-3.5 h-3.5" />
                  Unpin
                </button>
              </div>
            </div>

            {/* Schedule Waiting Room, Start Live Class & End Live & Save to History */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <button
                type="button"
                disabled={liveActionLoading}
                onClick={handleScheduleClass}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {liveActionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
                Schedule Waiting Room
              </button>

              <button
                type="button"
                disabled={liveActionLoading}
                onClick={handleStartLiveClass}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-[#0B1220] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {liveActionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radio className="w-4 h-4" />}
                Start Live Class
              </button>

              <button
                type="button"
                disabled={liveActionLoading}
                onClick={handleEndLiveAndSaveHistory}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {liveActionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <StopCircle className="w-4 h-4" />}
                End & Save History
              </button>
            </div>

            {liveStatusFeedback && (
              <p className="text-xs font-bold text-[#10B981] bg-slate-50 dark:bg-[#0B1220] border border-[#10B981]/50 rounded-xl p-3">
                {liveStatusFeedback}
              </p>
            )}

            {/* Collapsed Optional Advanced Settings + Marathon Quota Protection */}
            <details className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3.5" open>
              <summary className="cursor-pointer text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center justify-between select-none">
                <span>YT Live Chat Auto-Voter, Auto-LIVE & Marathon Quota Controls</span>
                <ChevronDown className="w-4 h-4 text-slate-400" />
              </summary>
              <div className="pt-3 mt-3 border-t border-slate-200 dark:border-[#253553] space-y-3">
                {/* Live Chat Connection Status Badge */}
                <div
                  className={`rounded-xl px-3 py-2.5 border text-xs font-extrabold flex flex-wrap items-center justify-between gap-2 ${
                    activeLiveChatId
                      ? 'bg-[#10B981]/15 border-[#10B981] text-emerald-700 dark:text-[#10B981]'
                      : liveBroadcastContent === 'upcoming'
                        ? 'bg-[#F5B942]/15 border-[#F5B942] text-amber-800 dark:text-[#F5B942]'
                        : liveBroadcastContent === 'live'
                          ? 'bg-[#EF4444]/15 border-[#EF4444] text-rose-700 dark:text-[#F43F5E]'
                          : 'bg-white dark:bg-[#131D31] border-slate-200 dark:border-[#253553] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span>
                    {activeLiveChatId
                      ? `YT Chat Connected (${activeLiveChatId.slice(0, 8)}…${activeLiveChatId.slice(-5)})`
                      : liveBroadcastContent === 'upcoming'
                        ? 'Scheduled (Auto-checking every 20s for LIVE)'
                        : liveBroadcastContent === 'live'
                          ? 'Live Chat disabled/unavailable on this YouTube video'
                          : liveBroadcastContent === 'none'
                            ? 'Video is not currently LIVE (no active chat)'
                            : 'YT Chat Status: Not checked yet'}
                  </span>
                  <span className="text-[11px] font-bold opacity-85">{ytPollStatus}</span>
                </div>

                {/* Telemetry + Quota Meter + Poll Interval Controls */}
                <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-[#F5B942] font-extrabold">
                      <Gauge className="w-4 h-4 shrink-0" />
                      Last Sync: {lastSyncTimeLabel} • YT Comments Loaded: {ytCommentsLoadedCount} • YT Votes Counted: {ytVotesCountedForCurrentQ} (Total: {ytVotesCountedTotal}) • Quota Used Today: ~{quotaUsedToday.toLocaleString()} / 10,000 units
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-[#0B1220] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        quotaUsedToday > 8500
                          ? 'bg-[#EF4444]'
                          : quotaUsedToday > 6000
                            ? 'bg-[#F5B942]'
                            : 'bg-[#10B981]'
                      }`}
                      style={{ width: `${Math.min(100, Math.round((quotaUsedToday / 10000) * 100))}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300">
                        Poll Speed:
                      </span>
                      {([6, 10, 15] as const).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => {
                            setYtPollIntervalSec(sec);
                            saveLocalYtSettings({
                              youtubeApiKey: sanitizeApiKey(youtubeApiKey),
                              channelInput,
                              ytPollIntervalSec: sec,
                              mirrorDuringPollOff,
                            });
                            void handleUpdateSessionField({ ytChatPollIntervalSec: sec });
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                            ytPollIntervalSec === sec
                              ? 'bg-[#F5B942] text-[#0B1220]'
                              : 'bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553]'
                          }`}
                        >
                          {sec}s {sec === 10 ? '(Balanced)' : sec === 6 ? '(Fast)' : '(Eco)'}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !mirrorDuringPollOff;
                        setMirrorDuringPollOff(next);
                        saveLocalYtSettings({
                          youtubeApiKey: sanitizeApiKey(youtubeApiKey),
                          channelInput,
                          ytPollIntervalSec,
                          mirrorDuringPollOff: next,
                        });
                        void handleUpdateSessionField({ mirrorChatDuringPollOff: next });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer ${
                        mirrorDuringPollOff
                          ? 'bg-[#10B981] border-[#10B981] text-[#0B1220]'
                          : 'bg-slate-100 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553] text-slate-500'
                      }`}
                    >
                      Mirror YT Chat during Poll OFF: {mirrorDuringPollOff ? 'ON (16s)' : 'OFF (Quota Saver)'}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                    YouTube Channel URL / Handle (or UC... Channel ID)
                  </label>
                  <input
                    type="text"
                    value={channelInput}
                    onChange={(e) => setChannelInput(e.target.value)}
                    placeholder="https://www.youtube.com/@pktheenglishhub or @handle or UC..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                    YouTube Data API v3 Key (Direct HTTPS — No OAuth Required)
                  </label>
                  <div className="relative">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={youtubeApiKey}
                      onChange={(e) => setYoutubeApiKey(e.target.value)}
                      placeholder="AIzaSy... (paste key here)"
                      className="w-full pl-3 pr-10 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                    >
                      {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-700 dark:text-[#F5B942] flex items-start gap-1.5 pt-1">
                    <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      Security Tip: In Google Cloud Console, restrict your API key to <strong>YouTube Data API v3</strong> and your deployed website URL (HTTP referrer).
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={syncLoading}
                    onClick={handleSyncChannel}
                    className="px-4 py-2 rounded-xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {syncLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Save Advanced Settings
                  </button>

                  <button
                    type="button"
                    disabled={manualFetchLoading}
                    onClick={handleFetchCommentsNow}
                    className="px-4 py-2 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {manualFetchLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Zap className="w-3.5 h-3.5" />
                    )}
                    Fetch Comments Now
                  </button>
                </div>

                {syncFeedback && (
                  <p
                    className={`text-xs font-bold rounded-xl px-3 py-2 border break-words ${
                      syncFeedback.tone === 'ok'
                        ? 'text-emerald-700 dark:text-[#10B981] bg-[#10B981]/10 border-[#10B981]'
                        : syncFeedback.tone === 'error'
                          ? 'text-rose-700 dark:text-[#F43F5E] bg-[#EF4444]/10 border-[#EF4444]'
                          : 'text-amber-800 dark:text-[#F5B942] bg-[#F5B942]/10 border-[#F5B942]'
                    }`}
                  >
                    {syncFeedback.text}
                  </p>
                )}

                {manualFetchFeedback && (
                  <p
                    className={`text-xs font-bold rounded-xl px-3 py-2 border break-words ${
                      manualFetchFeedback.tone === 'ok'
                        ? 'text-emerald-700 dark:text-[#10B981] bg-[#10B981]/10 border-[#10B981]'
                        : manualFetchFeedback.tone === 'error'
                          ? 'text-rose-700 dark:text-[#F43F5E] bg-[#EF4444]/10 border-[#EF4444]'
                          : 'text-amber-800 dark:text-[#F5B942] bg-[#F5B942]/10 border-[#F5B942]'
                    }`}
                  >
                    {manualFetchFeedback.text}
                  </p>
                )}
              </div>
            </details>
          </div>

          {/* Right: Points, Timer & Question Prompt */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-extrabold">Points & Timer Presets</h2>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                  Points per Question ({session?.pointsPerQuestion || 50} PTS)
                </label>
                <div className="flex flex-wrap gap-2">
                  {POINTS_CHIPS.map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      onClick={() => {
                        setCustomPoints(String(pts));
                        handleUpdateSessionField({ pointsPerQuestion: pts });
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold tabular-nums cursor-pointer ${
                        session?.pointsPerQuestion === pts
                          ? 'bg-[#F5B942] text-[#0B1220]'
                          : 'bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553]'
                      }`}
                    >
                      {pts}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={customPoints}
                    onChange={(e) => setCustomPoints(e.target.value)}
                    onBlur={() =>
                      handleUpdateSessionField({
                        pointsPerQuestion: Math.max(1, Math.min(1000, Number(customPoints) || 50)),
                      })
                    }
                    className="w-20 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold text-center tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                  Timer Duration ({session?.timerSeconds || 30}s)
                </label>
                <div className="flex flex-wrap gap-2">
                  {TIMER_CHIPS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setCustomTimer(String(sec));
                        handleUpdateSessionField({ timerSeconds: sec });
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold tabular-nums cursor-pointer ${
                        session?.timerSeconds === sec
                          ? 'bg-[#10B981] text-[#0B1220]'
                          : 'bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553]'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={customTimer}
                    onChange={(e) => setCustomTimer(e.target.value)}
                    onBlur={() =>
                      handleUpdateSessionField({
                        timerSeconds: Math.max(5, Math.min(300, Number(customTimer) || 30)),
                      })
                    }
                    className="w-20 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold text-center tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                  Optional Live Question Text for Q.{currentQ}
                </label>
                <input
                  type="text"
                  value={questionPrompt}
                  onChange={(e) => setQuestionPrompt(e.target.value)}
                  placeholder="Enter question headline..."
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                />
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('smartboard')}
                className="w-full min-h-[44px] rounded-xl bg-[#F5B942] hover:bg-[#e5aa35] text-[#0B1220] font-extrabold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <PenTool className="w-4 h-4" />
                Open Fullscreen Infinite Smartboard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INFINITE-SPACE SMARTBOARD (OPENS DIRECTLY IN FULLSCREEN) */}
      {activeTab === 'smartboard' && (
        <SmartboardCanvas
          slides={slides}
          currentPage={currentSlidePage}
          onChangePage={(page) => {
            setCurrentSlidePage(page);
            handleUpdateSessionField({ currentSlidePage: page });
          }}
          onUpdateSlides={handleUpdateSlides}
          onPushExplanation={(text) => handleUpdateSessionField({ explanationPopup: text })}
          quickPoll={{
            session,
            currentQuestionNo: currentQ,
            remainingSecCeil,
            activeKeyOption: (activeKeyEntry?.correctOption ||
              (['A', 'B', 'C', 'D'].includes(manualCorrectText.toUpperCase())
                ? (manualCorrectText.toUpperCase() as PollOption)
                : 'A')),
            answerKeyEntries,
            leaderboard,
            classHistory,
            ytChatMessages: syncedYtMessages.length > 0 ? syncedYtMessages : ytChatCacheRef.current,
            portalMessages: portalChatMessages,
            onStartPoll: handleStartPoll,
            onStopPoll: handleStopPoll,
            onPrevQuestion: handlePrevQuestion,
            onNextQuestion: handleNextQuestion,
            onResetPoll: handleResetCurrentPoll,
            onChangeTimer: (sec) => {
              setCustomTimer(String(sec));
              handleUpdateSessionField({ timerSeconds: sec });
            },
            onChangePoints: (pts) => {
              setCustomPoints(String(pts));
              handleUpdateSessionField({ pointsPerQuestion: pts });
            },
            onChangeAnswerKey: (opt) => {
              setManualCorrectText(opt);
              if (activeKeyEntry) {
                const updated = answerKeyEntries.map((e) =>
                  e.questionNo === currentQ ? { ...e, correctOption: opt } : e
                );
                setAnswerKeyEntries(updated);
                persistAnswerKey(updated);
              }
            },
            onSaveAnswerKeyEntries: (entries) => {
              setAnswerKeyEntries(entries);
              persistAnswerKey(entries);
            },
            onTogglePortalChatVotePickup: (enabled) => {
              handleUpdateSessionField({ portalChatVotePickup: enabled });
            },
            onSendPortalMessage: async (text) => {
              if (!user) return;
              await addDoc(collection(db, 'sessions', sessionId, 'portal_chat'), {
                userId: user.uid,
                displayName: (user.displayName || 'P.K. Sir').slice(0, 100),
                photoURL: (user.photoURL || '').slice(0, 500),
                role: 'owner',
                source: 'portal',
                text: text.slice(0, 500),
                createdAt: serverTimestamp(),
              });
            },
            onDeletePortalMessage: (id) => {
              void deleteDoc(doc(db, 'sessions', sessionId, 'portal_chat', id));
            },
            onDeleteYtMessage: (id) => {
              void updateDoc(doc(db, 'sessions', sessionId), {
                deletedChatMessageIds: arrayUnion(id),
                updatedAt: serverTimestamp(),
              });
            },
            onMuteUser: (uid, name) => {
              void updateDoc(doc(db, 'sessions', sessionId), {
                mutedUsers: arrayUnion(uid, name),
                updatedAt: serverTimestamp(),
              });
            },
            onBlockUser: (uid, name, source) => {
              void updateDoc(doc(db, 'sessions', sessionId), {
                mutedUsers: arrayUnion(uid, name),
                updatedAt: serverTimestamp(),
              });
              if (source === 'portal' && uid) {
                void updateDoc(doc(db, 'users', uid), {
                  status: 'blocked',
                  blockedReason: 'Blocked from Smartboard Live Chat by P.K. Sir.',
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
              }
            },
            onTriggerCelebration: handleRevealPodium,
            onResetLiveSession: handleResetFullSession,
            onStartFreshNewClass: async () => {
              await handleSaveClassHistory();
              await handleResetFullSession();
            },
            onClearAllTimeHistory: async () => {
              const snap = await getDocs(query(collection(db, 'class_history'), limit(500)));
              const batch = writeBatch(db);
              snap.docs.forEach((d) => batch.delete(d.ref));
              await batch.commit();
              onSyncLocalHistory?.([]);
            },
            onResumeHistory: (rec) => {
              handleUpdateSessionField({
                title: rec.title,
                videoId: rec.videoId || session?.videoId || '',
                currentQuestionNo: Math.max(1, rec.totalQuestions || 1),
                isPollActive: false,
                sessionStatus: 'live',
              });
            },
            onDeleteHistory: async (id) => {
              await deleteDoc(doc(db, 'class_history', id));
              onSyncLocalHistory?.(classHistory.filter((c) => c.id !== id));
            },
            onSyncNow: () => {
              void handleUpdateSessionField({ updatedAt: serverTimestamp() });
            },
          }}
          onExitFullscreen={() => setActiveTab('controls')}
        />
      )}

      {/* TAB 3: QUESTION BANK & VISUAL ANSWER KEY MANAGER (SYNCED WITH SMARTBOARD PDF) */}
      {activeTab === 'answer_key' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8">
            <VisualAnswerKeyPanel
              slides={slides}
              answerKeyEntries={answerKeyEntries}
              onChangeAnswerKeyEntries={(entries) => setAnswerKeyEntries(entries)}
              onSaveAnswerKey={(entries) => persistAnswerKey(entries)}
              onImportSharedPdfSlides={(newSlides) => {
                handleUpdateSlides(newSlides);
                setCurrentSlidePage(1);
                handleUpdateSessionField({ currentSlidePage: 1 });
              }}
            />
          </div>

          {/* Right: Question Bank CSV / JSON Importer & One-Tap Launch */}
          <div className="lg:col-span-4 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold">Question Bank (CSV / JSON)</h2>
              <label className="px-3 py-1.5 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Import CSV/JSON
                <input type="file" accept=".csv,.json" className="hidden" onChange={handleCsvQuestionUpload} />
              </label>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              One-tap launch pre-loaded questions directly to the live poll.
            </p>

            {questionBank.length === 0 ? (
              <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-5 text-xs text-slate-500 dark:text-slate-400">
                No CSV/JSON questions imported yet. Check Config for the CSV format sample.
              </div>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {questionBank.map((qb) => (
                  <div
                    key={qb.id}
                    className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-[#F5B942]">
                        Q.{qb.questionNo} · {qb.format.toUpperCase()}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleLaunchBankItem(qb)}
                        className="px-2.5 py-1 rounded-lg bg-[#10B981] text-[#0B1220] text-[11px] font-extrabold cursor-pointer"
                      >
                        One-Tap Launch
                      </button>
                    </div>
                    <p className="text-xs font-semibold line-clamp-2">{qb.prompt}</p>
                    <p className="text-[11px] text-[#10B981] font-bold">Key: {qb.correctAnswer}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: LIVE ANALYTICS & LEADERBOARD CONTROLS */}
      {activeTab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Vote Distribution + Fastest Finger */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">Live Distribution (Q.{currentQ})</h2>
                <span className="text-xs text-slate-400">{ytPollStatus}</span>
              </div>
              <p className="text-xs font-extrabold text-amber-600 dark:text-[#F5B942] tabular-nums">
                Total Votes: {aggregated.counts.total} (Web: {aggregated.counts.portal} • YT Chat:{' '}
                {aggregated.counts.ytChat})
              </p>

              <div className="space-y-2.5">
                {OPTIONS.map((opt) => {
                  const cnt = aggregated.counts[opt];
                  const pct = aggregated.counts.total > 0 ? Math.round((cnt / aggregated.counts.total) * 100) : 0;
                  const isKey = (activeKeyEntry?.correctOption || manualCorrectText) === opt;
                  return (
                    <div key={opt} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold tabular-nums">
                        <span className={isKey ? 'text-[#10B981]' : ''}>
                          Option {opt} {isKey ? '(Key)' : ''}
                        </span>
                        <span>
                          {cnt} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-3 rounded-lg bg-slate-100 dark:bg-[#0B1220] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isKey ? 'bg-[#10B981]' : 'bg-[#F5B942]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-[#F5B942]" />
                Fastest Finger First (Q.{currentQ})
              </h3>
              {aggregated.fastest.length === 0 ? (
                <p className="text-xs text-slate-400">Waiting for votes...</p>
              ) : (
                <div className="space-y-2.5">
                  {aggregated.fastest.map((f, idx) => {
                    const maxMs = Math.max(...aggregated.fastest.map((x) => x.responseMs), 1000);
                    const pct = Math.max(10, Math.round((f.responseMs / maxMs) * 100));
                    return (
                      <div key={`${f.name}_${idx}`} className="space-y-1">
                        <div className="flex justify-between text-xs font-bold">
                          <span className="truncate">
                            #{idx + 1} {f.name} ({f.source === 'yt_chat' ? 'YT' : 'Portal'} · {f.option})
                          </span>
                          <span className="text-[#10B981] tabular-nums">{formatSeconds(f.responseMs)}</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-[#0B1220] overflow-hidden">
                          <div className="h-full bg-[#10B981] rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Top 10 Admin Leaderboard + Row Delete + Clear Leaderboard + Most Missed Questions */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold">Live Leaderboard ({leaderboard.length})</h3>
                {leaderboard.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearEntireLeaderboard}
                    className="px-2.5 py-1 rounded-lg bg-[#F43F5E] text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Reset Leaderboard
                  </button>
                )}
              </div>

              {leaderboard.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  No rankings yet. Scores will appear here once the first live poll begins.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#253553] max-h-60 overflow-y-auto">
                  {leaderboard.slice(0, 20).map((entry, idx) => (
                    <div key={entry.userId} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold truncate">
                        #{idx + 1} {entry.displayName}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-extrabold text-amber-600 dark:text-[#F5B942] tabular-nums">
                          {entry.totalPoints} PTS · {formatSeconds(entry.avgResponseMs)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteLeaderboardRow(entry.userId, entry.displayName)}
                          title={`Delete ${entry.displayName}`}
                          className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-[#0B1220] border border-[#253553] text-[#F43F5E] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-[#253553]">
                <button
                  type="button"
                  onClick={() => exportLeaderboardToCsv(leaderboard, session?.title || 'quiz')}
                  className="py-2.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold text-[#10B981] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportPdfReport}
                  className="py-2.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold text-[#F5B942] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  PDF Report
                </button>
                <button
                  type="button"
                  onClick={handleSaveClassHistory}
                  className="py-2.5 rounded-xl bg-[#10B981] text-[#0B1220] text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save History
                </button>
                <button
                  type="button"
                  onClick={handleResetFullSession}
                  className="py-2.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-[#F43F5E] text-[#F43F5E] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Session
                </button>
              </div>
              {historyFeedback && <p className="text-xs font-bold text-[#10B981]">{historyFeedback}</p>}
            </div>

            {/* Most Missed Questions (< 40% Accuracy) */}
            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-2.5">
              <h3 className="text-sm font-extrabold flex items-center gap-1.5 text-[#F43F5E]">
                <AlertTriangle className="w-4 h-4" />
                Most Missed Questions (&lt; 40% Accuracy)
              </h3>
              {missedQuestions.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No low-accuracy questions flagged yet in this session.
                </p>
              ) : (
                <div className="space-y-2">
                  {missedQuestions.map((mq) => (
                    <div
                      key={mq.questionNo}
                      className="bg-slate-50 dark:bg-[#0B1220] border border-[#F43F5E]/40 rounded-xl p-2.5 flex items-center justify-between text-xs"
                    >
                      <span className="font-bold truncate">
                        Q.{mq.questionNo}: {mq.prompt}
                      </span>
                      <span className="font-extrabold text-[#F43F5E] tabular-nums shrink-0">
                        {mq.accuracyPct}% ({mq.correctVotes}/{mq.totalVotes})
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {classHistory.length > 0 && (
                <p className="text-[11px] text-slate-400 pt-1">
                  {classHistory.length} past session(s) archived in Live Class History.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: REGISTERED STUDENTS MANAGER (GMAIL USERS, BLOCK/UNBLOCK, POINTS ADJUSTER, DELETE) */}
      {activeTab === 'students' && (
        <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Users className="w-4 h-4 text-[#F5B942]" />
                Registered Students ({students.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time directory of Gmail-authenticated students. Block/unblock accounts, adjust points, or export CSV.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMinZeroFloor((f) => !f)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  minZeroFloor
                    ? 'bg-[#10B981] border-[#10B981] text-[#0B1220]'
                    : 'bg-slate-100 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553]'
                }`}
              >
                Min 0 Floor: {minZeroFloor ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => exportRegisteredStudentsCsv(students, leaderboardByUid)}
                className="px-3.5 py-2 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          {/* Search + Status Filter */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search student name or Gmail..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {(['all', 'active', 'blocked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStudentStatusFilter(st)}
                  className={`px-3 py-2 rounded-xl text-xs font-extrabold capitalize cursor-pointer ${
                    studentStatusFilter === st
                      ? 'bg-[#F5B942] text-[#0B1220]'
                      : 'bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {studentFeedback && (
            <div className="text-xs font-bold text-[#10B981] bg-slate-50 dark:bg-[#0B1220] border border-[#10B981]/50 rounded-xl px-3.5 py-2.5">
              {studentFeedback}
            </div>
          )}

          {filteredStudents.length === 0 ? (
            <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-8 text-center text-xs text-slate-400">
              {students.length === 0
                ? 'No registered students yet. Students appear here automatically as soon as they sign in with Gmail.'
                : 'No students match your current search or filter.'}
            </div>
          ) : (
            <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
              {filteredStudents.map((st) => {
                const lbInfo = leaderboardByUid.get(st.uid);
                const pts = lbInfo?.points ?? 0;
                const rank = lbInfo?.rank ?? null;
                const reasonLog = lbInfo?.entry.lastAdjustReason;
                const isBlockedStudent = st.status === 'blocked';
                const customVal = customDeltaByUid[st.uid] ?? '';
                const reasonVal = adjustReasonByUid[st.uid] ?? '';

                return (
                  <div
                    key={st.uid}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      isBlockedStudent
                        ? 'bg-rose-50 dark:bg-[#0B1220] border-[#F43F5E]'
                        : 'bg-slate-50 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {st.photoURL ? (
                          <img
                            src={st.photoURL}
                            alt={st.displayName}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-xl object-cover border border-[#F5B942] shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-[#131D31] border border-[#253553] text-[#F5B942] font-extrabold text-sm flex items-center justify-center shrink-0">
                            {(st.displayName || 'S').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-extrabold truncate">{st.displayName}</p>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                isBlockedStudent
                                  ? 'bg-[#F43F5E] text-white'
                                  : 'bg-[#10B981] text-[#0B1220]'
                              }`}
                            >
                              {isBlockedStudent ? 'Blocked' : 'Active'}
                            </span>
                            {st.uid === user?.uid && (
                              <span className="px-2 py-0.5 rounded-md bg-[#F5B942] text-[#0B1220] text-[10px] font-extrabold">
                                OWNER
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{st.email}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-right tabular-nums">
                          <p className="text-sm font-extrabold text-amber-600 dark:text-[#F5B942]">{pts} PTS</p>
                          <p className="text-[11px] text-slate-400">Rank {rank ? `#${rank}` : '--'}</p>
                        </div>

                        {st.uid !== user?.uid && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleBlockStudent(st)}
                              className={`px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                                isBlockedStudent
                                  ? 'bg-[#10B981] text-[#0B1220]'
                                  : 'bg-[#F43F5E] text-white'
                              }`}
                            >
                              {isBlockedStudent ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Unblock
                                </>
                              ) : (
                                <>
                                  <Ban className="w-3.5 h-3.5" />
                                  Block
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(st)}
                              title={`Delete ${st.displayName}`}
                              className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-[#F43F5E] text-[#F43F5E] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Points Adjuster Row */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-[#253553]">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        Adjust Points:
                      </span>
                      {[10, 50, -10, -50].map((delta) => (
                        <button
                          key={delta}
                          type="button"
                          onClick={() => handleAdjustStudentPoints(st, delta)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold tabular-nums cursor-pointer ${
                            delta > 0
                              ? 'bg-[#10B981] text-[#0B1220]'
                              : 'bg-white dark:bg-[#131D31] border border-[#F43F5E] text-[#F43F5E]'
                          }`}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </button>
                      ))}

                      <input
                        type="number"
                        value={customVal}
                        onChange={(e) =>
                          setCustomDeltaByUid((prev) => ({ ...prev, [st.uid]: e.target.value }))
                        }
                        placeholder="+/- PTS"
                        className="w-20 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-xs font-bold text-center tabular-nums"
                      />
                      <input
                        type="text"
                        value={reasonVal}
                        onChange={(e) =>
                          setAdjustReasonByUid((prev) => ({ ...prev, [st.uid]: e.target.value }))
                        }
                        placeholder="Optional reason note..."
                        className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const num = Number(customVal);
                          if (Number.isFinite(num) && num !== 0) {
                            void handleAdjustStudentPoints(st, Math.round(num));
                            setCustomDeltaByUid((prev) => ({ ...prev, [st.uid]: '' }));
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#F5B942] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Apply
                      </button>
                    </div>

                    {reasonLog && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Last adjustment: <span className="font-semibold">{reasonLog}</span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: MODERATION, ANNOUNCEMENTS & DOUBTS */}
      {activeTab === 'moderation' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-extrabold">Teacher Announcement & Chat Moderation</h2>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                Pinned Teacher Announcement Bar
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={announcementInput}
                  onChange={(e) => setAnnouncementInput(e.target.value)}
                  placeholder="e.g., Next test on Sunday 7 PM — Revise Tense rules!"
                  className="flex-1 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateSessionField({ pinnedAnnouncement: announcementInput.trim().slice(0, 300) })
                  }
                  className="px-4 py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold cursor-pointer"
                >
                  Pin Live
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                Profanity Filter Words (comma-separated)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={profanityInput}
                  onChange={(e) => setProfanityInput(e.target.value)}
                  className="flex-1 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateSessionField({
                      profanityList: profanityInput
                        .split(',')
                        .map((w) => w.trim().toLowerCase())
                        .filter(Boolean)
                        .slice(0, 100),
                    })
                  }
                  className="px-4 py-2.5 rounded-xl bg-[#10B981] text-[#0B1220] text-xs font-extrabold cursor-pointer"
                >
                  Save Filter
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold">Muted Chat Users ({session?.mutedUsers?.length || 0})</p>
              <div className="flex flex-wrap gap-1.5">
                {(session?.mutedUsers || []).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() =>
                      handleUpdateSessionField({
                        mutedUsers: (session?.mutedUsers || []).filter((x) => x !== u),
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0B1220] border border-[#F43F5E] text-xs font-bold text-[#F43F5E] cursor-pointer"
                  >
                    {u} × (Unmute)
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold">
                Student Doubts & Confusion Alerts ({raisedHandsCount} Hands Raised)
              </h2>
            </div>

            {openDoubts.length === 0 ? (
              <p className="text-xs text-slate-400">No unresolved student doubts right now.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {openDoubts.map((d) => (
                  <div
                    key={d.id}
                    className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#F5B942]">{d.displayName}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{d.message}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        d.id &&
                        updateDoc(doc(db, 'sessions', sessionId, 'doubts', d.id), { resolved: true })
                      }
                      className="px-2.5 py-1 rounded-lg bg-[#10B981] text-[#0B1220] text-[11px] font-extrabold shrink-0 cursor-pointer"
                    >
                      Resolve
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <SetupConfigModal isOpen={setupOpen} onClose={() => setSetupOpen(false)} />
    </div>
  );
}
