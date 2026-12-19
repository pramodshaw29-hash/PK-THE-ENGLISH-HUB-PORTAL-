import { OWNER_EMAILS } from './config/owner';

export type PollOption = 'A' | 'B' | 'C' | 'D';
export type AnswerValue = PollOption | 'TRUE' | 'FALSE' | 'TEXT';
export type QuestionFormat = 'mcq' | 'true_false' | 'multi_select' | 'short_text';
export type ClassSessionStatus = 'idle' | 'scheduled' | 'live' | 'recorded';
export type AppSection =
  | 'dashboard'
  | 'live_room'
  | 'history'
  | 'leaderboard'
  | 'reports'
  | 'admin';

export const PRIMARY_ADMIN_EMAIL = OWNER_EMAILS[0] || 'pramodshaw29@gmail.com';
export const DEFAULT_SESSION_ID = 'pk_live_session_main';
export const BRAND_EMBLEM_URL = '/src/assets/images/pk_hub_emblem_1797583082058.jpg';
export const FALLBACK_THUMBNAIL_URL = '/src/assets/images/pk_live_thumbnail_1797583082340.jpg';

export interface VideoItem {
  videoId: string;
  title: string;
  description?: string;
  thumbnailUrl: string;
  publishedAt?: string;
  status?: 'live' | 'recorded';
  durationLabel?: string;
  topicTag?: string;
}

export interface ChannelConfig {
  channelId?: string;
  channelTitle: string;
  channelHandle?: string;
  channelUrl?: string;
  avatarUrl?: string;
  subscriberCount?: string;
  activeVideoId?: string;
  activeSessionId: string;
  syncMode: 'api' | 'manual' | 'fallback';
  liveVideos?: VideoItem[];
  latestVideos?: VideoItem[];
  shorts?: VideoItem[];
  updatedAt?: unknown;
}

export interface PollCounts {
  A: number;
  B: number;
  C: number;
  D: number;
  TRUE?: number;
  FALSE?: number;
  portal: number;
  ytChat: number;
  total: number;
}

export interface FastestResponder {
  name: string;
  option: string;
  responseMs: number;
  source: 'portal' | 'yt_chat';
}

export interface QuestionAccuracyStat {
  questionNo: number;
  prompt?: string;
  totalVotes: number;
  correctVotes: number;
  accuracyPct: number;
}

export interface QuizSession {
  ownerId: string;
  title: string;
  videoId?: string;
  videoTitle?: string;
  videoDescription?: string;
  scheduleText?: string;
  sessionStatus?: ClassSessionStatus;
  liveStartedAtMs?: number;
  isPollActive: boolean;
  currentQuestionNo: number;
  currentSlidePage: number;
  pollStartedAt?: unknown;
  pollStartedAtMs?: number;
  timerSeconds: number;
  pointsPerQuestion: number;
  questionFormat?: QuestionFormat;
  negativeMarking?: boolean;
  negativePoints?: number;
  blindMode?: boolean;
  streakMultiplier?: boolean;
  ytChatPollIntervalSec?: 6 | 10 | 15;
  mirrorChatDuringPollOff?: boolean;
  deletedChatMessageIds?: string[];
  pinnedAnnouncement?: string;
  explanationPopup?: string;
  podiumVisible?: boolean;
  mutedUsers?: string[];
  profanityList?: string[];
  questionStats?: Record<string, QuestionAccuracyStat>;
  showResult: boolean;
  revealedCorrectOption: string;
  questionPrompt?: string;
  counts?: PollCounts;
  fastestResponders?: FastestResponder[];
  confettiNonce?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PollAnswer {
  userId: string;
  displayName: string;
  questionNo: number;
  option: AnswerValue;
  selectedOptions?: string[];
  textAnswer?: string;
  source: 'portal' | 'yt_chat';
  responseMs: number;
  submittedAt?: unknown;
  createdAt?: unknown;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  photoURL?: string;
  source?: 'portal' | 'yt_chat' | 'mixed';
  totalPoints: number;
  correctCount: number;
  answeredCount: number;
  currentStreak: number;
  bestStreak: number;
  avgResponseMs: number;
  fastestMs: number;
  webFastestMs?: number;
  webAvgResponseMs?: number;
  lastScoredQuestionNo: number;
  lastAdjustReason?: string;
  updatedAt?: unknown;
}

export interface RegisteredStudent {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  ytHandle?: string;
  status: 'active' | 'blocked';
  blockedReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PortalChatMessage {
  id?: string;
  userId: string;
  displayName: string;
  photoURL?: string;
  role: 'owner' | 'student';
  source: 'portal' | 'yt_chat';
  text: string;
  createdAt?: unknown;
}

export interface UnifiedChatItem {
  id: string;
  userId: string;
  authorChannelId?: string;
  displayName: string;
  photoURL?: string;
  role: 'owner' | 'student';
  source: 'portal' | 'yt_chat';
  text: string;
  parsedOption?: PollOption | null;
  timestampMs: number;
}

export interface AnswerKeyEntry {
  pageNumber: number;
  title: string;
  isSkipped: boolean;
  questionNo: number | null;
  correctOption: PollOption;
}

export interface QuestionBankItem {
  id: string;
  questionNo: number;
  format: QuestionFormat;
  prompt: string;
  options?: { A: string; B: string; C: string; D: string };
  correctAnswer: string;
  explanation?: string;
  slidePage?: number;
}

export interface ChatMessage {
  id: string;
  author: string;
  authorChannelId: string;
  avatarUrl?: string;
  text: string;
  parsedOption: PollOption | null;
  publishedAt: string;
}

export interface StudentDoubt {
  id?: string;
  userId: string;
  displayName: string;
  type: 'raise_hand' | 'doubt';
  message?: string;
  resolved: boolean;
  createdAt?: unknown;
}

export interface ClassHistoryRecord {
  id?: string;
  title: string;
  videoId?: string;
  thumbnailUrl?: string;
  description?: string;
  status?: 'live' | 'recorded';
  startedAtIso?: string;
  savedAtIso?: string;
  totalQuestions: number;
  participantCount: number;
  topThree?: Array<{ name: string; points: number }>;
  missedQuestions?: QuestionAccuracyStat[];
  savedAt?: unknown;
}

export type SmartboardTool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'calligraphy'
  | 'highlighter'
  | 'laser'
  | 'line'
  | 'arrow'
  | 'double_arrow'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'text'
  | 'sticky'
  | 'pixel_eraser'
  | 'stroke_eraser';

export type BoardBackground =
  | 'dark_navy'
  | 'blackboard'
  | 'white'
  | 'paper'
  | 'ruled'
  | 'grid'
  | 'dots';

export interface DrawStroke {
  id: string;
  kind: 'freehand' | 'shape';
  tool: SmartboardTool;
  color: string;
  size: number;
  points: Array<{ x: number; y: number }>;
}

export interface BoardTextItem {
  id: string;
  kind: 'text' | 'sticky';
  x: number;
  y: number;
  width: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface SmartboardSlide {
  pageNumber: number;
  title: string;
  imageDataUrl?: string;
  width?: number;
  height?: number;
  background?: BoardBackground;
  strokes: DrawStroke[];
  items: BoardTextItem[];
}
