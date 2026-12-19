import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  MessageSquareText,
  HelpCircle,
  Trophy,
  FileText,
  ThumbsUp,
  Zap,
  Flame,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  Hand,
  Award,
  Send,
  Share2,
  Pin,
  Sparkles,
  VolumeX,
  Trash2,
  Ban,
  X,
  CheckSquare,
  Square,
  ExternalLink,
  UserCheck,
  Tv,
  Info,
} from 'lucide-react';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { launchConfetti, playCorrectSound, playTickSound, playWrongSound } from '../lib/soundAndConfetti';
import {
  filterProfanity,
  formatSeconds,
  generateRankCardPng,
  getTimestampMs,
  normalizeHandle,
  parseAnswerOption,
} from '../lib/utils';
import type {
  AnswerValue,
  ChannelConfig,
  ChatMessage,
  LeaderboardEntry,
  PollAnswer,
  PollOption,
  PortalChatMessage,
  QuizSession,
  UnifiedChatItem,
} from '../types';
import { YouTubePlayer } from './YouTubePlayer';

type RoomTab = 'chat' | 'poll' | 'leaderboard' | 'description';
type ChatSubTab = 'portal' | 'youtube' | 'help';
type LeaderboardFilterTab = 'all' | 'web_fastest' | 'yt_voters';

interface LiveQuizRoomProps {
  sessionId: string;
  channel: ChannelConfig;
  session: QuizSession | null;
  leaderboard: LeaderboardEntry[];
  muted: boolean;
  onBack: () => void;
}

const MCQ_OPTIONS: PollOption[] = ['A', 'B', 'C', 'D'];
const DEFAULT_PROFANITY = ['spam', 'scam', 'abuse'];

export function LiveQuizRoom({
  sessionId,
  channel,
  session,
  leaderboard,
  muted,
  onBack,
}: LiveQuizRoomProps) {
  const { user, isAdmin, isPreviewMode, myYtHandle, updateYtHandle } = useAuth();
  const [activeTab, setActiveTab] = useState<RoomTab>('poll');
  const [chatSubTab, setChatSubTab] = useState<ChatSubTab>('portal');
  const [ytViewMode, setYtViewMode] = useState<'feed' | 'embed'>('feed');
  const [lbFilter, setLbFilter] = useState<LeaderboardFilterTab>('all');

  // Portal Chat + YouTube Mirror Feed State
  const [portalMessages, setPortalMessages] = useState<Array<PortalChatMessage & { id: string }>>([]);
  const [ytChatMessages, setYtChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const cooldownUntilRef = useRef<number>(0);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Student YouTube Handle Linking (Anti-Duplicate)
  const [ytHandleDraft, setYtHandleDraft] = useState(myYtHandle);
  const [savingHandle, setSavingHandle] = useState(false);

  // Voting State
  const [myAnswer, setMyAnswer] = useState<PollAnswer | null>(null);
  const [multiSelected, setMultiSelected] = useState<PollOption[]>([]);
  const [shortText, setShortText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Bottom Action Modals & Alerts
  const [scorecardOpen, setScorecardOpen] = useState(false);
  const [podiumOpen, setPodiumOpen] = useState(false);
  const [doubtModalOpen, setDoubtModalOpen] = useState(false);
  const [doubtInput, setDoubtInput] = useState('');
  const [actionToast, setActionToast] = useState<string | null>(null);

  const lastScoredQRef = useRef<number>(0);
  const lastConfettiNonceRef = useRef<number>(session?.confettiNonce || 0);
  const lastTickSecRef = useRef<number>(-1);

  const isRecordedMode = session?.sessionStatus === 'recorded';
  const isScheduledMode = session?.sessionStatus === 'scheduled';
  const activeVideoId = session?.videoId || channel.activeVideoId || '';
  const activeVideoTitle =
    session?.videoTitle || session?.title || 'P.K. THE ENGLISH HUB — Live Class';
  const activeVideoDesc =
    session?.videoDescription ||
    'Join the live English class. Vote A, B, C, or D when Poll is ON!';

  useEffect(() => {
    setYtHandleDraft(myYtHandle);
  }, [myYtHandle]);

  // Default to Live Chat when entering a SCHEDULED waiting room, or Description if RECORDED
  useEffect(() => {
    if (isRecordedMode && activeTab !== 'description') {
      setActiveTab('description');
    } else if (isScheduledMode && activeTab === 'poll') {
      setActiveTab('chat');
    }
  }, [isRecordedMode, isScheduledMode, activeTab]);

  // High-precision countdown tick while poll is active
  useEffect(() => {
    if (!session?.isPollActive) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [session?.isPollActive, session?.pollStartedAtMs, session?.currentQuestionNo]);

  // 3-second chat cooldown tick
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      const rem = Math.ceil((cooldownUntilRef.current - Date.now()) / 1000);
      setCooldownSec(rem > 0 ? rem : 0);
    }, 250);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  // Listen to Built-in Portal Chat (latest 50 messages from Firestore)
  useEffect(() => {
    if (!user || isRecordedMode) return;
    const chatColPath = `sessions/${sessionId}/portal_chat`;
    const qChat = query(
      collection(db, 'sessions', sessionId, 'portal_chat'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      qChat,
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as PortalChatMessage),
        }));
        setPortalMessages(docs.reverse());
      },
      (error) => handleFirestoreError(error, OperationType.LIST, chatColPath)
    );
    return () => unsub();
  }, [sessionId, user, isRecordedMode]);

  // Listen to Owner-polled YouTube Live Chat mirror feed (capped 50)
  useEffect(() => {
    if (!user || isRecordedMode) return;
    const chatPath = `sessions/${sessionId}/chat_feed/latest`;
    const unsub = onSnapshot(
      doc(db, 'sessions', sessionId, 'chat_feed', 'latest'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { messages?: ChatMessage[] };
          setYtChatMessages((data.messages || []).slice(-50));
        } else {
          setYtChatMessages([]);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, chatPath)
    );
    return () => unsub();
  }, [sessionId, user, isRecordedMode]);

  // Open Podium automatically when Teacher triggers podiumVisible
  useEffect(() => {
    if (session?.podiumVisible) {
      setPodiumOpen(true);
      launchConfetti();
    }
  }, [session?.podiumVisible]);

  // Authoritative server poll start time (immune to student clock skew!)
  const pollStartServerMs =
    getTimestampMs(session?.pollStartedAt) || session?.pollStartedAtMs || 0;

  // Live listener on student's own vote for currentQuestionNo (gets resolved server submittedAt!)
  const currentQ = session?.currentQuestionNo || 1;
  useEffect(() => {
    setMultiSelected([]);
    setShortText('');
    if (!user || !session) {
      setMyAnswer(null);
      return;
    }

    const webAnswerId = `q${currentQ}_web_${user.uid}`;
    const legacyAnswerId = `q${currentQ}_${user.uid}`;
    const unsubWeb = onSnapshot(
      doc(db, 'sessions', sessionId, 'answers', webAnswerId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PollAnswer;
          const serverSubMs = getTimestampMs(data.submittedAt) || getTimestampMs(data.createdAt);
          const computedMs =
            serverSubMs > 0 && pollStartServerMs > 0
              ? Math.max(50, Math.min(300000, serverSubMs - pollStartServerMs))
              : data.responseMs;
          setMyAnswer({ ...data, responseMs: computedMs });
        } else {
          getDoc(doc(db, 'sessions', sessionId, 'answers', legacyAnswerId))
            .then((leg) => {
              if (leg.exists()) {
                setMyAnswer(leg.data() as PollAnswer);
              } else {
                setMyAnswer(null);
              }
            })
            .catch(() => setMyAnswer(null));
        }
      },
      () => {
        setMyAnswer(null);
      }
    );

    return () => unsubWeb();
  }, [sessionId, currentQ, user, Boolean(session), pollStartServerMs]);

  // Detect if linked YT handle already voted in YT Chat for this active question (Anti-Duplicate!)
  const linkedYtVote = useMemo(() => {
    const myNorm = normalizeHandle(myYtHandle);
    if (!myNorm || !session?.isPollActive || pollStartServerMs <= 0) return null;
    for (const msg of ytChatMessages) {
      if (!msg.parsedOption) continue;
      const msgTime = Date.parse(msg.publishedAt);
      if (!Number.isFinite(msgTime) || msgTime < pollStartServerMs) continue;
      const authorNorm = normalizeHandle(msg.author);
      const chanNorm = normalizeHandle(msg.authorChannelId);
      if (authorNorm === myNorm || chanNorm === myNorm) {
        return {
          option: msg.parsedOption,
          responseMs: Math.max(50, msgTime - pollStartServerMs),
        };
      }
    }
    return null;
  }, [myYtHandle, session?.isPollActive, pollStartServerMs, ytChatMessages]);

  // Timer math
  const timerSeconds = session?.timerSeconds || 30;
  const elapsedMs = pollStartServerMs > 0 ? Math.max(0, nowMs - pollStartServerMs) : 0;
  const remainingMs = session?.isPollActive ? Math.max(0, timerSeconds * 1000 - elapsedMs) : 0;
  const remainingSecCeil = Math.ceil(remainingMs / 1000);
  const timerProgressPct = session?.isPollActive
    ? Math.max(0, Math.min(100, (remainingMs / (timerSeconds * 1000)) * 100))
    : 0;
  const isTimeUp = Boolean(session?.isPollActive && pollStartServerMs > 0 && remainingMs <= 0);

  // Subtle tick sound in last 5s
  useEffect(() => {
    if (!session?.isPollActive || myAnswer || remainingSecCeil <= 0 || remainingSecCeil > 5) return;
    if (lastTickSecRef.current !== remainingSecCeil) {
      lastTickSecRef.current = remainingSecCeil;
      playTickSound(muted);
    }
  }, [session?.isPollActive, myAnswer, remainingSecCeil, muted]);

  // Global Admin-triggered confetti
  useEffect(() => {
    const nonce = session?.confettiNonce || 0;
    if (nonce > lastConfettiNonceRef.current) {
      lastConfettiNonceRef.current = nonce;
      playCorrectSound(muted);
      launchConfetti();
    }
  }, [session?.confettiNonce, muted]);

  const checkAnswerCorrect = (ans: PollAnswer, revealed: string, format: string): boolean => {
    if (!revealed) return false;
    if (format === 'multi_select') {
      const expected = revealed
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .sort()
        .join(',');
      const got = (ans.selectedOptions || [ans.option]).map((s) => s.toUpperCase()).sort().join(',');
      return expected === got;
    }
    if (format === 'short_text') {
      return (ans.textAnswer || '').trim().toLowerCase() === revealed.trim().toLowerCase();
    }
    return ans.option.toUpperCase() === revealed.trim().toUpperCase();
  };

  // Score calculation + Sound & Confetti on Result Reveal (uses server-synced responseMs!)
  useEffect(() => {
    if (!user || !session || isRecordedMode) return;
    if (!session.showResult || !session.revealedCorrectOption) return;
    if (!myAnswer || myAnswer.questionNo !== session.currentQuestionNo) return;
    if (lastScoredQRef.current === session.currentQuestionNo) return;

    lastScoredQRef.current = session.currentQuestionNo;
    const isCorrect = checkAnswerCorrect(
      myAnswer,
      session.revealedCorrectOption,
      session.questionFormat || 'mcq'
    );

    if (isCorrect) {
      playCorrectSound(muted);
      launchConfetti();
    } else {
      playWrongSound(muted);
    }

    const lbDocRef = doc(db, 'sessions', sessionId, 'leaderboard', user.uid);
    getDoc(lbDocRef)
      .then(async (snap) => {
        const existing = snap.exists() ? (snap.data() as LeaderboardEntry) : null;
        if (existing && existing.lastScoredQuestionNo >= session.currentQuestionNo) return;

        const prevPoints = existing?.totalPoints || 0;
        const prevCorrect = existing?.correctCount || 0;
        const prevAnswered = existing?.answeredCount || 0;
        const prevStreak = existing?.currentStreak || 0;
        const prevBest = existing?.bestStreak || 0;
        const prevAvgMs = existing?.avgResponseMs || 0;
        const prevFastest = existing?.fastestMs || 0;
        const prevWebAvg = existing?.webAvgResponseMs || prevAvgMs;
        const prevWebFastest = existing?.webFastestMs || prevFastest;

        const nextAnswered = prevAnswered + 1;
        const nextStreak = isCorrect ? prevStreak + 1 : 0;

        let earned = 0;
        if (isCorrect) {
          let mult = 1;
          if (session.streakMultiplier) {
            if (nextStreak >= 10) mult = 2;
            else if (nextStreak >= 5) mult = 1.5;
            else if (nextStreak >= 3) mult = 1.2;
          }
          earned = Math.round(session.pointsPerQuestion * mult);
        } else if (session.negativeMarking) {
          earned = -(session.negativePoints || Math.max(1, Math.round(session.pointsPerQuestion / 4)));
        }

        const cleanSpeedMs = Math.max(50, Math.min(300000, myAnswer.responseMs));
        const nextAvgMs = Math.round((prevAvgMs * prevAnswered + cleanSpeedMs) / nextAnswered);
        const nextFastest = prevFastest > 0 ? Math.min(prevFastest, cleanSpeedMs) : cleanSpeedMs;
        const nextWebAvg = Math.round((prevWebAvg * prevAnswered + cleanSpeedMs) / nextAnswered);
        const nextWebFastest = prevWebFastest > 0 ? Math.min(prevWebFastest, cleanSpeedMs) : cleanSpeedMs;

        const payload: LeaderboardEntry = {
          userId: user.uid,
          displayName: (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 100),
          photoURL: (user.photoURL || '').slice(0, 500),
          source: existing?.source === 'yt_chat' ? 'mixed' : 'portal',
          totalPoints: Math.max(-10000, prevPoints + earned),
          correctCount: prevCorrect + (isCorrect ? 1 : 0),
          answeredCount: nextAnswered,
          currentStreak: nextStreak,
          bestStreak: Math.max(prevBest, nextStreak),
          avgResponseMs: nextAvgMs,
          fastestMs: nextFastest,
          webFastestMs: nextWebFastest,
          webAvgResponseMs: nextWebAvg,
          lastScoredQuestionNo: session.currentQuestionNo,
          updatedAt: serverTimestamp(),
        };

        await setDoc(lbDocRef, payload);
      })
      .catch((err) => console.warn('Leaderboard update skipped:', err));
  }, [session?.showResult, session?.revealedCorrectOption, session?.currentQuestionNo, myAnswer, user, sessionId, muted, session, isRecordedMode]);

  const submitAnswer = async (
    option: AnswerValue,
    extra?: { selectedOptions?: string[]; textAnswer?: string }
  ) => {
    if (isRecordedMode || !session || !session.isPollActive || isTimeUp || myAnswer || submitting) return;
    if (!user) {
      setActionToast('Please sign in with Gmail to submit live poll votes.');
      return;
    }
    if (linkedYtVote) {
      setActionToast(
        `Your linked YouTube Chat vote (${linkedYtVote.option}) is already locked for Q.${currentQ}!`
      );
      return;
    }

    setSubmitting(true);
    const optimisticMs = Math.max(50, Math.min(300000, Date.now() - (pollStartServerMs || Date.now())));
    const answerId = `q${session.currentQuestionNo}_web_${user.uid}`;
    const answerPath = `sessions/${sessionId}/answers/${answerId}`;

    const answerPayload: PollAnswer = {
      userId: user.uid,
      displayName: (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 100),
      questionNo: session.currentQuestionNo,
      option,
      ...(extra?.selectedOptions ? { selectedOptions: extra.selectedOptions } : {}),
      ...(extra?.textAnswer ? { textAnswer: extra.textAnswer } : {}),
      source: 'portal',
      responseMs: optimisticMs,
      submittedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'sessions', sessionId, 'answers', answerId), answerPayload);
      setMyAnswer({ ...answerPayload, createdAt: new Date().toISOString() });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, answerPath);
    } finally {
      setSubmitting(false);
    }
  };

  // Send message inside built-in mobile-friendly Portal Chat (with 3-second cooldown)
  const handleSendPortalChat = async () => {
    const clean = chatInput.trim();
    if (!clean || chatSending || cooldownSec > 0 || isRecordedMode) return;
    if (!user) {
      setActionToast('Please sign in with Gmail to send messages in Live Chat.');
      return;
    }
    const mutedList = session?.mutedUsers || [];
    if (!isAdmin && (mutedList.includes(user.uid) || mutedList.includes(user.displayName || ''))) {
      setActionToast('You have been muted in Live Chat by P.K. Sir.');
      return;
    }

    setChatSending(true);
    try {
      await addDoc(collection(db, 'sessions', sessionId, 'portal_chat'), {
        userId: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 100),
        photoURL: (user.photoURL || '').slice(0, 500),
        role: isAdmin ? 'owner' : 'student',
        source: 'portal',
        text: clean.slice(0, 500),
        createdAt: serverTimestamp(),
      });

      // Instant Portal Chat A/B/C/D Vote Pickup (Default: ON, deduped with Portal Poll buttons)
      const pickupOn = session?.portalChatVotePickup !== false;
      const parsedOpt = parseAnswerOption(clean);
      if (
        !isAdmin &&
        pickupOn &&
        parsedOpt &&
        session?.isPollActive &&
        !isTimeUp &&
        !myAnswer &&
        !linkedYtVote
      ) {
        const answerId = `q${session.currentQuestionNo}_web_${user.uid}`;
        const ansRef = doc(db, 'sessions', sessionId, 'answers', answerId);
        const existingSnap = await getDoc(ansRef).catch(() => null);
        if (!existingSnap || !existingSnap.exists()) {
          const optimisticMs = Math.max(
            50,
            Math.min(300000, Date.now() - (pollStartServerMs || Date.now()))
          );
          const payload: PollAnswer = {
            userId: user.uid,
            displayName: (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 100),
            questionNo: session.currentQuestionNo,
            option: parsedOpt,
            source: 'portal',
            responseMs: optimisticMs,
            submittedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          };
          await setDoc(ansRef, payload).catch(() => {});
          setMyAnswer({ ...payload, createdAt: new Date().toISOString() });
          setActionToast(`Vote "${parsedOpt}" locked from Portal Chat for Q.${session.currentQuestionNo}!`);
        }
      }

      setChatInput('');
      cooldownUntilRef.current = Date.now() + 3000;
      setCooldownSec(3);
    } catch (err) {
      setActionToast(err instanceof Error ? err.message : 'Unable to send chat message.');
    } finally {
      setChatSending(false);
    }
  };

  // Owner moderation inside Live Chat
  const handleDeleteChatMessage = async (item: UnifiedChatItem) => {
    if (!isAdmin) return;
    if (item.source === 'portal') {
      await deleteDoc(doc(db, 'sessions', sessionId, 'portal_chat', item.id));
    } else {
      await updateDoc(doc(db, 'sessions', sessionId), {
        deletedChatMessageIds: arrayUnion(item.id),
        updatedAt: serverTimestamp(),
      });
    }
  };

  const handleMuteChatUser = async (item: UnifiedChatItem) => {
    if (!isAdmin) return;
    await updateDoc(doc(db, 'sessions', sessionId), {
      mutedUsers: arrayUnion(item.userId, item.displayName),
      updatedAt: serverTimestamp(),
    });
    setActionToast(`Muted ${item.displayName} in Live Chat.`);
  };

  const handleBlockChatUser = async (item: UnifiedChatItem) => {
    if (!isAdmin || item.role === 'owner') return;
    await updateDoc(doc(db, 'sessions', sessionId), {
      mutedUsers: arrayUnion(item.userId, item.displayName),
      updatedAt: serverTimestamp(),
    });
    if (item.source === 'portal' && item.userId) {
      await updateDoc(doc(db, 'users', item.userId), {
        status: 'blocked',
        blockedReason: 'Blocked from Live Chat by P.K. Sir.',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    setActionToast(`Blocked ${item.displayName}.`);
  };

  const handleRaiseHand = async () => {
    if (!user) {
      setActionToast('Sign in with Gmail to raise your hand live.');
      return;
    }
    try {
      await addDoc(collection(db, 'sessions', sessionId, 'doubts'), {
        userId: user.uid,
        displayName: (user.displayName || 'Student').slice(0, 100),
        type: 'raise_hand',
        resolved: false,
        createdAt: serverTimestamp(),
      });
      setActionToast('Hand Raised! P.K. Sir alerted.');
    } catch (err) {
      console.warn(err);
    }
  };

  const handleSubmitDoubt = async () => {
    if (!doubtInput.trim()) return;
    if (!user) {
      setActionToast('Please sign in with Gmail to send a doubt to the teacher.');
      setDoubtModalOpen(false);
      return;
    }
    try {
      await addDoc(collection(db, 'sessions', sessionId, 'doubts'), {
        userId: user.uid,
        displayName: (user.displayName || 'Student').slice(0, 100),
        type: 'doubt',
        message: doubtInput.trim().slice(0, 300),
        resolved: false,
        createdAt: serverTimestamp(),
      });
      setDoubtInput('');
      setDoubtModalOpen(false);
      setActionToast('Doubt sent to Teacher inbox!');
    } catch (err) {
      console.warn(err);
    }
  };

  useEffect(() => {
    if (!actionToast) return;
    const t = window.setTimeout(() => setActionToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [actionToast]);

  // Unified Chat Feed (Portal Firestore + Owner-polled YT Chat), strictly capped to latest 50
  const blockedWords = session?.profanityList || DEFAULT_PROFANITY;
  const mutedUsers = session?.mutedUsers || [];
  const deletedIds = session?.deletedChatMessageIds || [];

  const unifiedMessages = useMemo<UnifiedChatItem[]>(() => {
    const fromPortal: UnifiedChatItem[] = portalMessages.map((m) => ({
      id: m.id,
      userId: m.userId,
      displayName: m.displayName,
      photoURL: m.photoURL,
      role: m.role || 'student',
      source: m.source || 'portal',
      text: m.text,
      timestampMs: getTimestampMs(m.createdAt) || Date.now(),
    }));

    const fromYt: UnifiedChatItem[] = ytChatMessages.map((m) => ({
      id: m.id,
      userId: m.authorChannelId || m.author,
      authorChannelId: m.authorChannelId,
      displayName: m.author,
      photoURL: m.avatarUrl,
      role: 'student',
      source: 'yt_chat',
      text: m.text,
      parsedOption: m.parsedOption,
      timestampMs: Date.parse(m.publishedAt) || Date.now(),
    }));

    return [...fromPortal, ...fromYt]
      .filter(
        (m) =>
          !deletedIds.includes(m.id) &&
          !mutedUsers.includes(m.userId) &&
          !mutedUsers.includes(m.displayName)
      )
      .sort((a, b) => a.timestampMs - b.timestampMs)
      .slice(-50);
  }, [portalMessages, ytChatMessages, deletedIds, mutedUsers]);

  // Auto-scroll chat when new messages arrive
  useEffect(() => {
    if (chatSubTab === 'portal' && activeTab === 'chat' && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [unifiedMessages.length, chatSubTab, activeTab]);

  // Filtered Fair Leaderboard Views
  const displayedLeaderboard = useMemo(() => {
    if (lbFilter === 'web_fastest') {
      return [...leaderboard]
        .filter((e) => e.source !== 'yt_chat' && (e.webFastestMs || e.fastestMs) > 0)
        .sort((a, b) => {
          const sa = a.webFastestMs || a.fastestMs || 999999;
          const sb = b.webFastestMs || b.fastestMs || 999999;
          if (sa !== sb) return sa - sb;
          return b.totalPoints - a.totalPoints;
        });
    }
    if (lbFilter === 'yt_voters') {
      return [...leaderboard]
        .filter((e) => e.source === 'yt_chat' || e.source === 'mixed')
        .sort((a, b) => {
          if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
          return (a.avgResponseMs || 999999) - (b.avgResponseMs || 999999);
        });
    }
    return leaderboard;
  }, [leaderboard, lbFilter]);

  const myIndex = leaderboard.findIndex((item) => item.userId === user?.uid);
  const myEntry = myIndex >= 0 ? leaderboard[myIndex] : null;
  const myRank = myIndex >= 0 ? myIndex + 1 : null;
  const accuracyPct =
    myEntry && myEntry.answeredCount > 0
      ? Math.round((myEntry.correctCount / myEntry.answeredCount) * 100)
      : 0;

  const fastestChampion = useMemo(() => {
    const valid = leaderboard.filter((e) => e.source !== 'yt_chat' && (e.webFastestMs || e.fastestMs) > 0);
    if (valid.length === 0) return null;
    return valid.reduce((best, cur) => {
      const curSp = cur.webFastestMs || cur.fastestMs;
      const bestSp = best.webFastestMs || best.fastestMs;
      return curSp < bestSp ? cur : best;
    }, valid[0]);
  }, [leaderboard]);

  const counts = session?.counts || { A: 0, B: 0, C: 0, D: 0, TRUE: 0, FALSE: 0, portal: 0, ytChat: 0, total: 0 };
  const totalVotes = Math.max(0, counts.total || counts.A + counts.B + counts.C + counts.D);

  const showPollInteractive = Boolean(
    !isRecordedMode && !isScheduledMode && session && (session.isPollActive || session.showResult)
  );
  const revealAnswers = Boolean(session?.showResult || isTimeUp);
  const revealedCorrect = session?.revealedCorrectOption || '';
  const questionFormat = session?.questionFormat || 'mcq';
  const hidePercentages = Boolean(session?.blindMode && !revealAnswers);

  const ytLiveChatEmbedUrl = activeVideoId
    ? `https://www.youtube.com/live_chat?v=${encodeURIComponent(activeVideoId)}&embed_domain=${encodeURIComponent(
        typeof window !== 'undefined' ? window.location.hostname : 'localhost'
      )}`
    : '';

  return (
    <div className="w-full space-y-4 pb-24 lg:pb-8">
      {/* Top Room Sub-Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-bold text-slate-800 dark:text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Dashboard
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                  isRecordedMode
                    ? 'bg-[#0B1220] border border-[#F5B942] text-[#F5B942]'
                    : isScheduledMode
                      ? 'bg-[#F5B942] text-[#0B1220]'
                      : 'bg-[#EF4444] text-white'
                }`}
              >
                {isRecordedMode ? 'RECORDED' : isScheduledMode ? 'SCHEDULED' : 'LIVE CLASS'}
              </span>
              <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                {activeVideoTitle}
              </span>
            </div>
            {isPreviewMode && !user && (
              <p className="text-[11px] text-amber-600 dark:text-[#F5B942]">
                Guest Preview Mode — Login with Gmail to vote & chat live
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-extrabold tabular-nums">
          {!isRecordedMode && (
            <button
              type="button"
              onClick={() => setActiveTab((t) => (t === 'chat' ? 'poll' : 'chat'))}
              className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0B1220]'
                  : 'bg-[#0B1220] border-[#38BDF8] text-[#38BDF8]'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              Chat
            </button>
          )}
          <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-amber-600 dark:text-[#F5B942]">
            {myEntry?.totalPoints ?? 0} PTS
          </span>
        </div>
      </div>

      {/* High-Contrast Solid Pinned Teacher Announcement Bar */}
      {session?.pinnedAnnouncement && (
        <div className="bg-[#F5B942] border-2 border-[#0B1220] dark:border-[#F5B942] rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-extrabold text-[#0B1220]">
          <Pin className="w-4 h-4 shrink-0" />
          <span>PINNED: {session.pinnedAnnouncement}</span>
        </div>
      )}

      {/* Instant Explanation Pop-Up Push Banner */}
      {session?.explanationPopup && (
        <div className="bg-emerald-50 dark:bg-[#131D31] border-2 border-[#10B981] rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs">
          <Sparkles className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold text-[#10B981]">Teacher Key Rule / Explanation</p>
            <p className="text-slate-700 dark:text-slate-200 mt-0.5">{session.explanationPopup}</p>
          </div>
        </div>
      )}

      {/* Main Full-Width Classroom Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Unobstructed Embedded YouTube Player + Navigation Tabs */}
        <div className="xl:col-span-7 space-y-3">
          <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl overflow-hidden">
            <YouTubePlayer videoId={activeVideoId} title={activeVideoTitle} />
            <div className="px-4 py-3 border-t border-slate-200 dark:border-[#253553] flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate max-w-md">
                {activeVideoTitle}
              </p>
              {activeVideoId && (
                <a
                  href={`https://www.youtube.com/watch?v=${activeVideoId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white text-xs font-extrabold whitespace-nowrap"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  Like & Subscribe on YouTube
                </a>
              )}
            </div>
          </div>

          {/* 4 Solid Navigation Tabs (Strictly hidden in Recorded mode) */}
          {!isRecordedMode ? (
            <>
              <nav className="grid grid-cols-4 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-1.5 gap-1.5">
                {[
                  { id: 'chat' as const, label: 'Live Chat', icon: MessageSquareText },
                  { id: 'poll' as const, label: 'Poll & Quiz', icon: HelpCircle },
                  { id: 'leaderboard' as const, label: 'Leaderboard', icon: Trophy },
                  { id: 'description' as const, label: 'Description', icon: FileText },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#F5B942] text-[#0B1220]'
                          : 'bg-slate-100 dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Compact Bottom Action Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={handleRaiseHand}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] hover:border-[#F5B942] text-xs font-bold text-slate-800 dark:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Hand className="w-4 h-4 text-[#F5B942]" />
                  Raise Hand
                </button>
                <button
                  type="button"
                  onClick={() => setScorecardOpen(true)}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] hover:border-[#10B981] text-xs font-bold text-slate-800 dark:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Award className="w-4 h-4 text-[#10B981]" />
                  Scorecard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPodiumOpen(true);
                    launchConfetti();
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] hover:border-[#F5B942] text-xs font-bold text-slate-800 dark:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trophy className="w-4 h-4 text-[#F5B942]" />
                  Class Podium
                </button>
                <button
                  type="button"
                  onClick={() => setDoubtModalOpen(true)}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] hover:border-sky-400 text-xs font-bold text-slate-800 dark:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MessageSquareText className="w-4 h-4 text-sky-400" />
                  Ask Doubt
                </button>
              </div>
            </>
          ) : (
            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4 flex items-center gap-2.5 text-xs font-bold text-slate-500 dark:text-slate-300">
              <Lock className="w-4 h-4 text-[#F5B942] shrink-0" />
              <span>This session has ended and is now in Recorded Mode. Polls and voting buttons are disabled.</span>
            </div>
          )}
        </div>

        {/* Right: Active Tab Content Workspace */}
        <div className="xl:col-span-5">
          {/* TAB 1: ALWAYS-VISIBLE MOBILE-FRIENDLY LIVE CHAT (3 SOLID PILLS) */}
          {activeTab === 'chat' && !isRecordedMode && (
            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-3.5 sm:p-4 space-y-3">
              {/* 3 Clean Solid Chat Mode Pills */}
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-[#0B1220] p-1 rounded-xl border border-slate-200 dark:border-[#253553]">
                <button
                  type="button"
                  onClick={() => setChatSubTab('portal')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer truncate ${
                    chatSubTab === 'portal'
                      ? 'bg-[#F5B942] text-[#0B1220]'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Portal Chat
                </button>
                <button
                  type="button"
                  onClick={() => setChatSubTab('youtube')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer truncate ${
                    chatSubTab === 'youtube'
                      ? 'bg-[#EF4444] text-white'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  YT Chat {ytChatMessages.length > 0 ? `(${ytChatMessages.length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setChatSubTab('help')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer truncate ${
                    chatSubTab === 'help'
                      ? 'bg-[#10B981] text-[#0B1220]'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  YT Help & Link
                </button>
              </div>

              {/* SUB-VIEW 1: PORTAL CHAT (Default Active — Works 100% on Mobile & Desktop!) */}
              {chatSubTab === 'portal' && (
                <div className="space-y-2.5">
                  {/* Pinned Teacher Comment inside Chat Box */}
                  {session?.pinnedAnnouncement && (
                    <div className="bg-[#F5B942] text-[#0B1220] rounded-xl px-3 py-2 flex items-center gap-2 text-xs font-extrabold">
                      <Pin className="w-3.5 h-3.5 shrink-0" />
                      <span className="line-clamp-2">{session.pinnedAnnouncement}</span>
                    </div>
                  )}

                  {/* Latest 50 Unified Messages (Web + Mirrored YT) */}
                  <div
                    ref={chatScrollRef}
                    className="h-[340px] overflow-y-auto space-y-2 pr-1 bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-2.5"
                  >
                    {unifiedMessages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-1.5">
                        <MessageSquareText className="w-7 h-7 text-[#F5B942]" />
                        <p className="text-xs font-extrabold text-slate-800 dark:text-white">
                          Portal Live Chat Ready
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Say hello, ask doubts, or vote! Messages work seamlessly on every mobile phone.
                        </p>
                      </div>
                    ) : (
                      unifiedMessages.map((msg) => {
                        const isOwnerMsg = msg.role === 'owner';
                        return (
                          <div
                            key={`${msg.source}_${msg.id}`}
                            className={`rounded-xl px-3 py-2 border flex items-start gap-2 ${
                              isOwnerMsg
                                ? 'bg-amber-50 dark:bg-[#1A2740] border-[#F5B942]'
                                : 'bg-white dark:bg-[#131D31] border-slate-200 dark:border-[#253553]'
                            }`}
                          >
                            {msg.photoURL ? (
                              <img
                                src={msg.photoURL}
                                alt={msg.displayName}
                                referrerPolicy="no-referrer"
                                className="w-7 h-7 rounded-lg object-cover border border-slate-200 dark:border-[#253553] shrink-0"
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] flex items-center justify-center text-[11px] font-extrabold text-[#F5B942] shrink-0">
                                {msg.displayName.slice(0, 1).toUpperCase()}
                              </div>
                            )}

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate">
                                    {msg.displayName}
                                  </span>
                                  {isOwnerMsg ? (
                                    <span className="px-1.5 py-0.5 rounded bg-[#F5B942] text-[#0B1220] text-[9px] font-extrabold">
                                      P.K. SIR
                                    </span>
                                  ) : msg.source === 'yt_chat' ? (
                                    <span className="px-1.5 py-0.5 rounded bg-[#EF4444] text-white text-[9px] font-extrabold">
                                      YT
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded bg-[#10B981] text-[#0B1220] text-[9px] font-extrabold">
                                      Web
                                    </span>
                                  )}
                                  {msg.parsedOption && (
                                    <span className="text-[10px] font-extrabold text-[#10B981]">
                                      · Vote {msg.parsedOption}
                                    </span>
                                  )}
                                </div>

                                {/* STRICT OWNER-ONLY CHAT MODERATION CONTROLS */}
                                {isAdmin && (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteChatMessage(msg)}
                                      title="Delete Message"
                                      className="p-1 rounded bg-slate-100 dark:bg-[#0B1220] text-slate-400 hover:text-[#F43F5E] cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                    {!isOwnerMsg && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleMuteChatUser(msg)}
                                          title="Mute User"
                                          className="p-1 rounded bg-slate-100 dark:bg-[#0B1220] text-slate-400 hover:text-amber-500 cursor-pointer"
                                        >
                                          <VolumeX className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleBlockChatUser(msg)}
                                          title="Block Student"
                                          className="p-1 rounded bg-slate-100 dark:bg-[#0B1220] text-slate-400 hover:text-[#EF4444] cursor-pointer"
                                        >
                                          <Ban className="w-3 h-3" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>

                              <p className="text-xs text-slate-700 dark:text-slate-200 break-words leading-snug">
                                {filterProfanity(msg.text, blockedWords)}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* YT Live Help Banner (Always visible right above chat input!) */}
                  <div className="bg-amber-50 dark:bg-[#0B1220] border border-[#F5B942]/60 rounded-xl px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-[#F5B942] leading-snug">
                    Poll ON hone par Website Poll tab dabaayein (Fastest Finger ke liye Best) YA YouTube Live Chat mein A/B/C/D likhein — dono count honge!
                  </div>

                  {/* Portal Chat Message Input + 3-Second Cooldown */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendPortalChat();
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      maxLength={500}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={
                        user
                          ? 'Type your message or doubt here...'
                          : 'Sign in with Gmail to chat...'
                      }
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#F5B942]"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || chatSending || cooldownSec > 0}
                      className="min-w-[78px] px-3.5 py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#e5aa35] disabled:opacity-50 text-[#0B1220] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {cooldownSec > 0 ? `${cooldownSec}s` : 'Send'}
                    </button>
                  </form>
                </div>
              )}

              {/* SUB-VIEW 2: YT CHAT (REAL API-SYNCED COMMENTS + OPTIONAL DESKTOP IFRAME) */}
              {chatSubTab === 'youtube' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex bg-slate-100 dark:bg-[#0B1220] p-1 rounded-xl border border-slate-200 dark:border-[#253553] gap-1">
                      <button
                        type="button"
                        onClick={() => setYtViewMode('feed')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                          ytViewMode === 'feed'
                            ? 'bg-[#EF4444] text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Live Feed ({ytChatMessages.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setYtViewMode('embed')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                          ytViewMode === 'embed'
                            ? 'bg-[#F5B942] text-[#0B1220]'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Official Embed
                      </button>
                    </div>

                    {activeVideoId && (
                      <a
                        href={`https://www.youtube.com/live_chat?v=${encodeURIComponent(activeVideoId)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-[#EF4444] text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0"
                      >
                        Open in YT App
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {ytViewMode === 'feed' ? (
                    <div className="h-[360px] overflow-y-auto space-y-2 pr-1 bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-2.5">
                      {ytChatMessages.filter((m) => !deletedIds.includes(m.id)).length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2">
                          <Tv className="w-7 h-7 text-[#EF4444]" />
                          <p className="text-xs font-extrabold text-slate-800 dark:text-white">
                            Waiting for Live YouTube Comments
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {session?.activeLiveChatId
                              ? 'Connected to YouTube Live Chat. Real comments will appear here as viewers post.'
                              : 'Once P.K. Sir connects the live YouTube stream with an active chat ID, real comments sync here automatically.'}
                          </p>
                        </div>
                      ) : (
                        ytChatMessages
                          .filter(
                            (m) =>
                              !deletedIds.includes(m.id) &&
                              !mutedUsers.includes(m.authorChannelId) &&
                              !mutedUsers.includes(m.author)
                          )
                          .slice(-50)
                          .map((msg) => {
                            const timeLabel = msg.publishedAt
                              ? new Date(msg.publishedAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })
                              : '';
                            const unifiedItem: UnifiedChatItem = {
                              id: msg.id,
                              userId: msg.authorChannelId || msg.author,
                              authorChannelId: msg.authorChannelId,
                              displayName: msg.author,
                              photoURL: msg.avatarUrl,
                              role: 'student',
                              source: 'yt_chat',
                              text: msg.text,
                              parsedOption: msg.parsedOption,
                              timestampMs: Date.parse(msg.publishedAt) || Date.now(),
                            };

                            return (
                              <div
                                key={msg.id}
                                className="rounded-xl px-3 py-2 border bg-white dark:bg-[#131D31] border-slate-200 dark:border-[#253553] flex items-start gap-2"
                              >
                                {msg.avatarUrl ? (
                                  <img
                                    src={msg.avatarUrl}
                                    alt={msg.author}
                                    referrerPolicy="no-referrer"
                                    className="w-7 h-7 rounded-full object-cover border border-[#EF4444]/40 shrink-0"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-full bg-[#EF4444]/15 text-[#EF4444] flex items-center justify-center text-[11px] font-extrabold shrink-0">
                                    {msg.author.slice(0, 1).toUpperCase()}
                                  </div>
                                )}

                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate">
                                        {msg.author}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-[#EF4444] text-white text-[9px] font-extrabold shrink-0">
                                        YT
                                      </span>
                                      {msg.parsedOption && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#10B981] text-[#0B1220] text-[9px] font-extrabold shrink-0">
                                          Vote {msg.parsedOption}
                                        </span>
                                      )}
                                      {timeLabel && (
                                        <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                                          {timeLabel}
                                        </span>
                                      )}
                                    </div>

                                    {isAdmin && (
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteChatMessage(unifiedItem)}
                                          title="Delete Message"
                                          className="p-1 rounded bg-slate-100 dark:bg-[#0B1220] text-slate-400 hover:text-[#F43F5E] cursor-pointer"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleMuteChatUser(unifiedItem)}
                                          title="Mute User"
                                          className="p-1 rounded bg-slate-100 dark:bg-[#0B1220] text-slate-400 hover:text-amber-500 cursor-pointer"
                                        >
                                          <VolumeX className="w-3 h-3" />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-700 dark:text-slate-200 break-words leading-snug">
                                    {filterProfanity(msg.text, blockedWords)}
                                  </p>
                                </div>
                              </div>
                            );
                          })
                      )}
                    </div>
                  ) : activeVideoId ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Note: Mobile browsers often restrict YouTube iframe embeds. Switch back to <strong>Live Feed</strong> or tap <strong>Open in YT App</strong> to comment.
                      </p>
                      <div className="w-full h-[340px] rounded-xl overflow-hidden border border-slate-200 dark:border-[#253553] bg-[#0B1220]">
                        <iframe
                          src={ytLiveChatEmbedUrl}
                          title="YouTube Live Chat"
                          className="w-full h-full border-0 block"
                          referrerPolicy="strict-origin-when-cross-origin"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      YouTube Live Chat embed connects automatically once a live video link is set.
                    </div>
                  )}
                </div>
              )}

              {/* SUB-VIEW 3: YT LIVE HELP & HANDLE LINKING */}
              {chatSubTab === 'help' && (
                <div className="space-y-3 bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-4">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs">
                      <p className="font-extrabold text-slate-900 dark:text-white">
                        How Live Voting & Chat Work Together
                      </p>
                      <p className="text-amber-700 dark:text-[#F5B942] font-bold">
                        Poll ON hone par Website Poll tab dabaayein (Fastest Finger ke liye Best) YA YouTube Live Chat mein A/B/C/D likhein — dono count honge!
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tip: Website Poll buttons record exact server millisecond speed with zero stream delay, ranking you fairly on the Fastest Finger (Web) board.
                      </p>
                    </div>
                  </div>

                  {user && (
                    <div className="pt-2 border-t border-slate-200 dark:border-[#253553] space-y-2">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 block">
                        My YouTube Channel Handle / Name (Anti-Duplicate Protection)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={80}
                          value={ytHandleDraft}
                          onChange={(e) => setYtHandleDraft(e.target.value)}
                          placeholder="e.g. @rahul_sharma or Rahul Sharma"
                          className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-xs"
                        />
                        <button
                          type="button"
                          disabled={savingHandle}
                          onClick={async () => {
                            setSavingHandle(true);
                            try {
                              await updateYtHandle(ytHandleDraft);
                              setActionToast('YouTube Handle saved! Duplicate votes prevented.');
                            } finally {
                              setSavingHandle(false);
                            }
                          }}
                          className="px-3.5 py-2 rounded-xl bg-[#10B981] text-[#0B1220] text-xs font-extrabold cursor-pointer"
                        >
                          {savingHandle ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: POLL & QUIZ (LIVE Sessions Only — NO Leaderboard below Poll!) */}
          {activeTab === 'poll' && !isRecordedMode && (
            <div className="space-y-4">
              {isScheduledMode ? (
                <div className="bg-white dark:bg-[#131D31] border-2 border-[#F5B942] rounded-2xl p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#F5B942] text-[#0B1220] flex items-center justify-center mx-auto">
                    <Clock className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Class Scheduled — Waiting Room Active
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Live MCQ Poll buttons will unlock automatically as soon as P.K. Sir goes live. Join Portal Live Chat meanwhile!
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className="px-4 py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] text-xs font-extrabold cursor-pointer"
                  >
                    Open Live Chat
                  </button>
                </div>
              ) : !showPollInteractive ? (
                <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] flex items-center justify-center mx-auto">
                    <Lock className="w-5 h-5 text-[#F5B942]" />
                  </div>
                  <p className="inline-block px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs font-extrabold text-amber-600 dark:text-[#F5B942]">
                    Poll: OFF (Teaching / Explanation Mode)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Watch the live explanation. Voting options unlock immediately when P.K. Sir clicks Start Poll.
                  </p>
                </div>
              ) : (
                <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-[#F5B942] text-[#0B1220] text-xs font-extrabold tabular-nums">
                        Q.{session?.currentQuestionNo}
                      </span>
                      <span className="text-xs font-extrabold text-[#10B981] tabular-nums">
                        +{session?.pointsPerQuestion} PTS
                        {session?.negativeMarking
                          ? ` / -${session.negativePoints || Math.round((session?.pointsPerQuestion || 50) / 4)}`
                          : ''}
                      </span>
                      {session?.blindMode && (
                        <span className="text-[10px] font-bold text-slate-400">· Silent Mode</span>
                      )}
                    </div>

                    <div
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold tabular-nums ${
                        isTimeUp || !session?.isPollActive
                          ? 'bg-slate-100 dark:bg-[#0B1220] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#253553]'
                          : remainingSecCeil <= 5
                            ? 'bg-[#EF4444] text-white'
                            : 'bg-slate-100 dark:bg-[#0B1220] text-amber-600 dark:text-[#F5B942] border border-slate-200 dark:border-[#253553]'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {session?.isPollActive ? (isTimeUp ? 'TIME UP' : `${remainingSecCeil}s`) : 'ENDED'}
                    </div>
                  </div>

                  {/* Countdown Bar */}
                  <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-[#0B1220] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-100 ${
                        remainingSecCeil <= 5 ? 'bg-[#EF4444]' : 'bg-[#F5B942]'
                      }`}
                      style={{ width: `${session?.isPollActive ? timerProgressPct : 0}%` }}
                    />
                  </div>

                  {session?.questionPrompt && (
                    <p className="text-sm font-bold text-slate-900 dark:text-white leading-relaxed">
                      {session.questionPrompt}
                    </p>
                  )}

                  {linkedYtVote && !myAnswer && (
                    <div className="bg-[#10B981]/15 border border-[#10B981] rounded-xl px-3 py-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-200">
                      Locked via linked YouTube Chat ({linkedYtVote.option}) — Speed: {formatSeconds(linkedYtVote.responseMs)}
                    </div>
                  )}

                  {revealAnswers && revealedCorrect && (
                    <div
                      className={`rounded-xl p-3 border flex items-center gap-2.5 text-xs font-bold ${
                        myAnswer &&
                        checkAnswerCorrect(myAnswer, revealedCorrect, questionFormat)
                          ? 'bg-[#10B981]/15 border-[#10B981] text-emerald-700 dark:text-emerald-200'
                          : myAnswer
                            ? 'bg-[#F43F5E]/15 border-[#F43F5E] text-rose-700 dark:text-rose-200'
                            : 'bg-slate-50 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {myAnswer && checkAnswerCorrect(myAnswer, revealedCorrect, questionFormat) ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                          <span>
                            Correct! +{session?.pointsPerQuestion} PTS · Your Speed:{' '}
                            {formatSeconds(myAnswer.responseMs)}
                          </span>
                        </>
                      ) : myAnswer ? (
                        <>
                          <XCircle className="w-4 h-4 text-[#F43F5E] shrink-0" />
                          <span>
                            Wrong Answer (Speed: {formatSeconds(myAnswer.responseMs)}) — Correct: {revealedCorrect}
                          </span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-4 h-4 text-[#F5B942] shrink-0" />
                          <span>Time Up! Correct Answer: {revealedCorrect}</span>
                        </>
                      )}
                    </div>
                  )}

                  {/* FORMAT 1: SINGLE-CHOICE MCQ */}
                  {questionFormat === 'mcq' && (
                    <div className="space-y-2.5">
                      {MCQ_OPTIONS.map((opt) => {
                        const isSelected = myAnswer?.option === opt;
                        const isCorrectOpt = revealAnswers && revealedCorrect === opt;
                        const isWrongSelected =
                          revealAnswers && isSelected && revealedCorrect && revealedCorrect !== opt;
                        const optCount = counts[opt] || 0;
                        const pct = totalVotes > 0 ? Math.round((optCount / totalVotes) * 100) : 0;
                        const showBars = !hidePercentages && Boolean(myAnswer || revealAnswers);

                        let btnStyle =
                          'bg-slate-50 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553] text-slate-900 dark:text-white hover:border-[#F5B942]';
                        if (isCorrectOpt) btnStyle = 'bg-[#10B981] border-[#10B981] text-[#0B1220]';
                        else if (isWrongSelected) btnStyle = 'bg-[#F43F5E] border-[#F43F5E] text-white';
                        else if (isSelected) btnStyle = 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]';

                        const disabled = Boolean(
                          !session?.isPollActive || isTimeUp || myAnswer || linkedYtVote || submitting
                        );

                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={disabled}
                            onClick={() => submitAnswer(opt)}
                            className={`w-full min-h-[52px] rounded-xl border-2 px-4 py-3 relative overflow-hidden text-left transition-colors ${btnStyle} ${
                              disabled ? '' : 'cursor-pointer'
                            }`}
                          >
                            {showBars && !isCorrectOpt && !isWrongSelected && !isSelected && (
                              <div
                                className="absolute inset-y-0 left-0 bg-slate-200 dark:bg-[#1A2740] transition-all duration-300"
                                style={{ width: `${pct}%` }}
                              />
                            )}
                            <div className="relative z-10 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <span className="w-8 h-8 rounded-lg bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] text-slate-900 dark:text-white flex items-center justify-center font-extrabold text-sm">
                                  {opt}
                                </span>
                                <span className="font-extrabold text-sm">Option {opt}</span>
                                {isSelected && <span className="text-[11px] font-bold underline">Your Vote</span>}
                              </div>
                              {showBars && (
                                <span className="text-xs font-extrabold tabular-nums">
                                  {pct}% ({optCount})
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* FORMAT 2: TRUE / FALSE */}
                  {questionFormat === 'true_false' && (
                    <div className="grid grid-cols-2 gap-3">
                      {(['TRUE', 'FALSE'] as const).map((opt) => {
                        const isSelected = myAnswer?.option === opt;
                        const isCorrectOpt = revealAnswers && revealedCorrect.toUpperCase() === opt;
                        const isWrongSelected =
                          revealAnswers && isSelected && revealedCorrect.toUpperCase() !== opt;
                        const disabled = Boolean(
                          !session?.isPollActive || isTimeUp || myAnswer || linkedYtVote || submitting
                        );

                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={disabled}
                            onClick={() => submitAnswer(opt)}
                            className={`min-h-[60px] rounded-xl border-2 font-extrabold text-sm transition-colors ${
                              isCorrectOpt
                                ? 'bg-[#10B981] border-[#10B981] text-[#0B1220]'
                                : isWrongSelected
                                  ? 'bg-[#F43F5E] border-[#F43F5E] text-white'
                                  : isSelected
                                    ? 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]'
                                    : 'bg-slate-50 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553] text-slate-900 dark:text-white hover:border-[#F5B942]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* FORMAT 3: MULTI-SELECT */}
                  {questionFormat === 'multi_select' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        {MCQ_OPTIONS.map((opt) => {
                          const checked =
                            myAnswer?.selectedOptions?.includes(opt) || multiSelected.includes(opt);
                          const disabled = Boolean(
                            !session?.isPollActive || isTimeUp || myAnswer || linkedYtVote || submitting
                          );
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                setMultiSelected((prev) =>
                                  prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
                                )
                              }
                              className={`min-h-[48px] px-3 rounded-xl border-2 font-extrabold text-xs flex items-center gap-2 ${
                                checked
                                  ? 'bg-[#F5B942] border-[#F5B942] text-[#0B1220]'
                                  : 'bg-slate-50 dark:bg-[#0B1220] border-slate-200 dark:border-[#253553] text-slate-900 dark:text-white'
                              }`}
                            >
                              {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                              Option {opt}
                            </button>
                          );
                        })}
                      </div>
                      {!myAnswer && (
                        <button
                          type="button"
                          disabled={multiSelected.length === 0 || !session?.isPollActive || isTimeUp || Boolean(linkedYtVote)}
                          onClick={() =>
                            submitAnswer(multiSelected[0] || 'A', {
                              selectedOptions: [...multiSelected].sort(),
                            })
                          }
                          className="w-full py-3 rounded-xl bg-[#10B981] text-[#0B1220] font-extrabold text-xs disabled:opacity-50"
                        >
                          Lock Multi-Select Answer ({multiSelected.sort().join(', ') || 'Select'})
                        </button>
                      )}
                    </div>
                  )}

                  {/* FORMAT 4: SHORT-TEXT / NUMERICAL */}
                  {questionFormat === 'short_text' && (
                    <div className="space-y-2.5">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          disabled={Boolean(myAnswer || !session?.isPollActive || isTimeUp || linkedYtVote)}
                          value={myAnswer?.textAnswer || shortText}
                          onChange={(e) => setShortText(e.target.value)}
                          placeholder="Type short answer or number..."
                          className="flex-1 px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-sm text-slate-900 dark:text-white"
                        />
                        {!myAnswer && (
                          <button
                            type="button"
                            disabled={!shortText.trim() || !session?.isPollActive || isTimeUp || Boolean(linkedYtVote)}
                            onClick={() =>
                              submitAnswer('TEXT', { textAnswer: shortText.trim().slice(0, 100) })
                            }
                            className="px-4 py-3 rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs disabled:opacity-50"
                          >
                            Submit
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {myAnswer && !revealAnswers && (
                    <div className="bg-[#F5B942]/15 border border-[#F5B942] rounded-xl px-3.5 py-2.5 text-center text-xs font-extrabold text-amber-700 dark:text-[#F5B942] tabular-nums">
                      Vote locked ({myAnswer.selectedOptions?.join(',') || myAnswer.textAnswer || myAnswer.option}) · Your Speed:{' '}
                      <span className="text-slate-900 dark:text-white">{formatSeconds(myAnswer.responseMs)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Compact Single-Line Summary */}
              <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-xl px-4 py-3 flex items-center justify-between text-xs font-extrabold tabular-nums">
                <span>Your Rank #{myRank ?? '--'}</span>
                <span className="text-slate-400">·</span>
                <span className="inline-flex items-center gap-1 text-[#F5B942]">
                  <Flame className="w-3.5 h-3.5" />
                  Streak {myEntry?.currentStreak ?? 0}
                </span>
                <span className="text-slate-400">·</span>
                <span className="inline-flex items-center gap-1 text-[#10B981]">
                  <Zap className="w-3.5 h-3.5" />
                  {myEntry?.avgResponseMs ? formatSeconds(myEntry.avgResponseMs) : '--'}
                </span>
              </div>
            </div>
          )}

          {/* TAB 3: FAIR LEADERBOARD (TAP-TO-VIEW ONLY — 3 SOLID FILTER PILLS) */}
          {activeTab === 'leaderboard' && !isRecordedMode && (
            <div className="space-y-3.5">
              {/* Highlighted MY RANK Card */}
              <div className="bg-white dark:bg-[#131D31] border-2 border-[#F5B942] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-600 dark:text-[#F5B942]">MY RANK</span>
                  <button
                    type="button"
                    onClick={() =>
                      generateRankCardPng({
                        studentName: user?.displayName || 'Student',
                        rank: myRank,
                        points: myEntry?.totalPoints ?? 0,
                        streak: myEntry?.currentStreak ?? 0,
                        avgSpeedMs: myEntry?.avgResponseMs ?? 0,
                        accuracyPct,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#10B981] text-[#0B1220] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3 h-3" />
                    Share Rank Card
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl py-2 px-1">
                    <p className="text-[10px] text-slate-400">Rank</p>
                    <p className="text-sm font-extrabold tabular-nums">#{myRank ?? '--'}</p>
                  </div>
                  <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl py-2 px-1">
                    <p className="text-[10px] text-slate-400">Score</p>
                    <p className="text-sm font-extrabold text-[#F5B942] tabular-nums">
                      {myEntry?.totalPoints ?? 0}
                    </p>
                  </div>
                  <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl py-2 px-1">
                    <p className="text-[10px] text-slate-400">Streak</p>
                    <p className="text-sm font-extrabold text-[#10B981] tabular-nums">
                      {myEntry?.currentStreak ?? 0} 🔥
                    </p>
                  </div>
                  <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl py-2 px-1">
                    <p className="text-[10px] text-slate-400">Speed</p>
                    <p className="text-xs font-extrabold text-sky-400 tabular-nums">
                      {myEntry?.avgResponseMs ? formatSeconds(myEntry.avgResponseMs) : '--'}
                    </p>
                  </div>
                </div>
              </div>

              {/* 3 Fair Leaderboard Filter Pills */}
              <div className="grid grid-cols-3 gap-1.5 bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setLbFilter('all')}
                  className={`py-2 px-1.5 rounded-lg text-[10px] sm:text-[11px] font-extrabold cursor-pointer truncate ${
                    lbFilter === 'all' ? 'bg-[#F5B942] text-[#0B1220]' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  All (Combined)
                </button>
                <button
                  type="button"
                  onClick={() => setLbFilter('web_fastest')}
                  className={`py-2 px-1.5 rounded-lg text-[10px] sm:text-[11px] font-extrabold cursor-pointer truncate ${
                    lbFilter === 'web_fastest' ? 'bg-[#10B981] text-[#0B1220]' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  ⚡ Fastest (Web)
                </button>
                <button
                  type="button"
                  onClick={() => setLbFilter('yt_voters')}
                  className={`py-2 px-1.5 rounded-lg text-[10px] sm:text-[11px] font-extrabold cursor-pointer truncate ${
                    lbFilter === 'yt_voters' ? 'bg-[#EF4444] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  📺 YT Voters
                </button>
              </div>

              {displayedLeaderboard.length === 0 ? (
                <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  {lbFilter === 'all'
                    ? 'No rankings yet. Scores will appear here once the first live poll begins.'
                    : lbFilter === 'web_fastest'
                      ? 'No Website Poll Fastest Finger timings recorded yet.'
                      : 'No YouTube Live Chat poll voters recorded yet.'}
                </div>
              ) : (
                <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0B1220] border-b border-slate-200 dark:border-[#253553] flex items-center justify-between text-xs font-extrabold">
                    <span>
                      {lbFilter === 'web_fastest'
                        ? '⚡ Fastest Finger First (Web Poll Only)'
                        : lbFilter === 'yt_voters'
                          ? '📺 YouTube Chat Voters'
                          : 'Top 50 Combined'}
                    </span>
                    <span className="text-slate-400 tabular-nums">{displayedLeaderboard.length}</span>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-[#253553] max-h-[340px] overflow-y-auto">
                    {displayedLeaderboard.slice(0, 50).map((entry, idx) => {
                      const speedVal =
                        lbFilter === 'web_fastest'
                          ? entry.webFastestMs || entry.fastestMs
                          : entry.fastestMs;
                      const isYt = entry.source === 'yt_chat';

                      return (
                        <div
                          key={entry.userId}
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                            entry.userId === user?.uid ? 'bg-[#F5B942]/10' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums ${
                                idx === 0
                                  ? 'bg-[#F5B942] text-[#0B1220]'
                                  : idx === 1
                                    ? 'bg-slate-300 text-[#0B1220]'
                                    : idx === 2
                                      ? 'bg-amber-700 text-white'
                                      : 'bg-slate-100 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553]'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-bold truncate">{entry.displayName}</p>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold shrink-0 ${
                                    isYt
                                      ? 'bg-[#EF4444] text-white'
                                      : 'bg-[#10B981] text-[#0B1220]'
                                  }`}
                                >
                                  {entry.source === 'mixed' ? 'Web+YT' : isYt ? 'YT' : 'Web'}
                                </span>
                              </div>
                              <p className="text-[10px] text-slate-400 tabular-nums">
                                {speedVal ? `${formatSeconds(speedVal)} fastest` : '--'} · Streak {entry.currentStreak}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-xs font-extrabold tabular-nums shrink-0 ${
                              lbFilter === 'web_fastest'
                                ? 'text-[#10B981]'
                                : 'text-amber-600 dark:text-[#F5B942]'
                            }`}
                          >
                            {lbFilter === 'web_fastest'
                              ? formatSeconds(speedVal || 0)
                              : `${entry.totalPoints} PTS`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {fastestChampion && (
                <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-xl p-3 flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-600 dark:text-[#F5B942] inline-flex items-center gap-1.5">
                    <Zap className="w-4 h-4" />
                    Fastest Web Finger: {fastestChampion.displayName}
                  </span>
                  <span className="font-extrabold text-[#10B981] tabular-nums">
                    {formatSeconds(fastestChampion.webFastestMs || fastestChampion.fastestMs)}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('poll')}
                className="w-full min-h-[44px] rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs cursor-pointer"
              >
                Back to Live Poll
              </button>
            </div>
          )}

          {/* TAB 4: DESCRIPTION */}
          {(activeTab === 'description' || isRecordedMode) && (
            <div className="bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{activeVideoTitle}</h2>
              {session?.scheduleText && (
                <p className="text-xs font-bold text-amber-600 dark:text-[#F5B942]">{session.scheduleText}</p>
              )}
              <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {activeVideoDesc}
              </p>

              {/* Optional YT Handle Profile Linker inside Description / Student Profile */}
              {user && (
                <div className="pt-3 border-t border-slate-200 dark:border-[#253553] space-y-2">
                  <p className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Tv className="w-3.5 h-3.5 text-[#EF4444]" />
                    My YouTube Channel Handle / Name (Optional Anti-Duplicate)
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={ytHandleDraft}
                      onChange={(e) => setYtHandleDraft(e.target.value)}
                      placeholder="@yourhandle or YT Display Name"
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
                    />
                    <button
                      type="button"
                      disabled={savingHandle}
                      onClick={async () => {
                        setSavingHandle(true);
                        try {
                          await updateYtHandle(ytHandleDraft);
                          setActionToast('YouTube Handle saved!');
                        } finally {
                          setSavingHandle(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#10B981] text-[#0B1220] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      {savingHandle ? '...' : 'Save'}
                    </button>
                  </div>
                </div>
              )}

              {channel.channelUrl && (
                <a
                  href={channel.channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center w-full py-2.5 rounded-xl bg-[#EF4444] text-white text-xs font-extrabold"
                >
                  Like & Subscribe on {channel.channelTitle}
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Action Toast */}
      {actionToast && (
        <div className="fixed bottom-20 lg:bottom-6 right-6 z-50 bg-[#131D31] border-2 border-[#F5B942] text-white px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-2xl">
          {actionToast}
        </div>
      )}

      {/* Personal Scorecard Modal */}
      {scorecardOpen && (
        <div className="fixed inset-0 z-50 bg-[#070C16]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">Personal Scorecard</h3>
              <button
                type="button"
                onClick={() => setScorecardOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#0B1220] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3">
                <p className="text-[11px] text-slate-400">Attempted</p>
                <p className="text-xl font-extrabold tabular-nums">{myEntry?.answeredCount ?? 0}</p>
              </div>
              <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3">
                <p className="text-[11px] text-slate-400">Accuracy</p>
                <p className="text-xl font-extrabold text-[#10B981] tabular-nums">{accuracyPct}%</p>
              </div>
              <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3">
                <p className="text-[11px] text-slate-400">Avg Speed</p>
                <p className="text-xl font-extrabold text-sky-400 tabular-nums">
                  {myEntry?.avgResponseMs ? formatSeconds(myEntry.avgResponseMs) : '--'}
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] rounded-xl p-3">
                <p className="text-[11px] text-slate-400">Live Rank</p>
                <p className="text-xl font-extrabold text-[#F5B942] tabular-nums">#{myRank ?? '--'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setScorecardOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* End-of-Class Podium Viewer */}
      {podiumOpen && (
        <div className="fixed inset-0 z-50 bg-[#070C16]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#131D31] border-2 border-[#F5B942] rounded-3xl p-6 text-white space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-[#F5B942] flex items-center gap-2">
                <Trophy className="w-5 h-5" />
                End-of-Class Top 3 Podium
              </h3>
              <button
                type="button"
                onClick={() => setPodiumOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#0B1220] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 items-end pt-4 text-center">
              <div className="bg-[#0B1220] border border-slate-400 rounded-2xl p-3 space-y-1">
                <span className="inline-block px-2 py-0.5 rounded bg-slate-300 text-[#0B1220] text-xs font-extrabold">
                  2nd
                </span>
                <p className="text-xs font-bold truncate">
                  {leaderboard[1]?.displayName || '--'}
                </p>
                <p className="text-sm font-extrabold text-slate-300 tabular-nums">
                  {leaderboard[1]?.totalPoints ?? 0} PTS
                </p>
              </div>
              <div className="bg-[#0B1220] border-2 border-[#F5B942] rounded-2xl p-4 space-y-1.5 -mt-4">
                <span className="inline-block px-2.5 py-0.5 rounded bg-[#F5B942] text-[#0B1220] text-xs font-extrabold">
                  1st Champion
                </span>
                <p className="text-sm font-extrabold truncate">
                  {leaderboard[0]?.displayName || '--'}
                </p>
                <p className="text-base font-extrabold text-[#F5B942] tabular-nums">
                  {leaderboard[0]?.totalPoints ?? 0} PTS
                </p>
              </div>
              <div className="bg-[#0B1220] border border-amber-700 rounded-2xl p-3 space-y-1">
                <span className="inline-block px-2 py-0.5 rounded bg-amber-700 text-white text-xs font-extrabold">
                  3rd
                </span>
                <p className="text-xs font-bold truncate">
                  {leaderboard[2]?.displayName || '--'}
                </p>
                <p className="text-sm font-extrabold text-amber-400 tabular-nums">
                  {leaderboard[2]?.totalPoints ?? 0} PTS
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPodiumOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs"
            >
              Back to Class
            </button>
          </div>
        </div>
      )}

      {/* Ask Doubt Modal */}
      {doubtModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#070C16]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#131D31] border border-slate-200 dark:border-[#253553] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Ask Teacher a Doubt</h3>
              <button
                type="button"
                onClick={() => setDoubtModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#0B1220] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={doubtInput}
              onChange={(e) => setDoubtInput(e.target.value)}
              placeholder="Write your grammar or question doubt concisely..."
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200 dark:border-[#253553] text-xs"
            />
            <button
              type="button"
              onClick={handleSubmitDoubt}
              className="w-full py-2.5 rounded-xl bg-[#F5B942] text-[#0B1220] font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              Send Doubt to Teacher
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
