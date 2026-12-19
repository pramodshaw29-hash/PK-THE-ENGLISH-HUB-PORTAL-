import type {
  AnswerKeyEntry,
  ClassHistoryRecord,
  LeaderboardEntry,
  PollOption,
  QuestionBankItem,
  QuestionFormat,
  RegisteredStudent,
} from '../types';

const HISTORY_LOCAL_KEY = 'pk_live_class_history_v1';

export function extractVideoId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : '';
    }
    const vParam = url.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}/.test(vParam)) return vParam.slice(0, 11);
    const parts = url.pathname.split('/').filter(Boolean);
    for (const seg of ['live', 'shorts', 'embed', 'v']) {
      const idx = parts.indexOf(seg);
      if (idx >= 0 && parts[idx + 1]) {
        const candidate = parts[idx + 1].slice(0, 11);
        if (/^[a-zA-Z0-9_-]{11}$/.test(candidate)) return candidate;
      }
    }
  } catch {
    // Regex fallback for pasted partial strings
    const match = trimmed.match(/(?:v=|youtu\.be\/|youtube\.com\/(?:live|embed|shorts)\/)([a-zA-Z0-9_-]{11})/);
    if (match?.[1]) return match[1];
  }
  return '';
}

export function getYouTubeThumbnailUrl(videoId?: string): string {
  if (!videoId) return '';
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

export function loadLocalClassHistory(): ClassHistoryRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ClassHistoryRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalClassHistory(records: ClassHistoryRecord[]): void {
  try {
    localStorage.setItem(HISTORY_LOCAL_KEY, JSON.stringify(records.slice(0, 50)));
  } catch {
    // ignore storage quota
  }
}

export function parseAnswerOption(text: string): PollOption | null {
  const cleaned = text.trim().toUpperCase();
  if (!cleaned) return null;
  const exact = cleaned.match(/^[\[\(\s]*([ABCD])[\]\)\.\!\:\-\?\s]*$/);
  if (exact) return exact[1] as PollOption;
  const prefixed = cleaned.match(
    /^(?:OPTION|OPT|ANS|ANSWER|CHOICE)[\s:\-\.]*[\[\(]?([ABCD])[\]\)]?(?:\s+(?:SIR|MAM|MA'AM|JI|PK\s+SIR|CORRECT|HOGA|HAI|PLEASE|PLS))?[\.\!\?\)\]\s]*$/
  );
  if (prefixed) return prefixed[1] as PollOption;
  const suffixed = cleaned.match(
    /^[\[\(]?([ABCD])[\]\)\.\!\:\-]*(?:\s+(?:OPTION|OPT|ANS|ANSWER|SIR|MAM|MA'AM|JI|PK\s+SIR|CORRECT|HOGA|HAI|PLEASE|PLS))[\.\!\?\)\]\s]*$/
  );
  if (suffixed) return suffixed[1] as PollOption;
  return null;
}

export function getTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return Number.isFinite(ts) ? ts : 0;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      const m = obj.toMillis();
      return Number.isFinite(m) ? m : 0;
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000 + Math.round((obj.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

export function normalizeHandle(raw?: string): string {
  return (raw || '').trim().toLowerCase().replace(/^@+/, '').replace(/\s+/g, ' ');
}

function getQuotaStorageKey(): string {
  return `pk_yt_quota_${new Date().toISOString().slice(0, 10)}`;
}

export function loadTodayYtQuota(): number {
  try {
    const raw = localStorage.getItem(getQuotaStorageKey());
    const n = Number(raw || '0');
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function addTodayYtQuota(units: number): number {
  const next = Math.max(0, loadTodayYtQuota() + units);
  try {
    localStorage.setItem(getQuotaStorageKey(), String(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function filterProfanity(text: string, blockedWords: string[]): string {
  if (!text || blockedWords.length === 0) return text;
  let result = text;
  for (const raw of blockedWords) {
    const word = raw.trim();
    if (!word) continue;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '***');
  }
  return result;
}

export function formatSeconds(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0.00s';
  return `${(ms / 1000).toFixed(2)}s`;
}

export function formatDateTimeLabel(iso?: string): string {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function recalculateQuestionNumbers(entries: AnswerKeyEntry[]): AnswerKeyEntry[] {
  let qCounter = 1;
  return entries.map((entry) => {
    if (entry.isSkipped) {
      return { ...entry, questionNo: null };
    }
    const assigned = qCounter;
    qCounter += 1;
    return { ...entry, questionNo: assigned };
  });
}

export function parseQuestionBankCsv(csvText: string): QuestionBankItem[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const items: QuestionBankItem[] = [];
  const startIdx =
    lines[0].toLowerCase().includes('question') || lines[0].toLowerCase().includes('prompt') ? 1 : 0;

  for (let i = startIdx; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) continue;
    const rawFormat = (cols[1] || 'mcq').toLowerCase();
    const format: QuestionFormat =
      rawFormat === 'true_false' || rawFormat === 'tf'
        ? 'true_false'
        : rawFormat === 'multi_select' || rawFormat === 'multi'
          ? 'multi_select'
          : rawFormat === 'short_text' || rawFormat === 'numerical'
            ? 'short_text'
            : 'mcq';

    items.push({
      id: `qb_${Date.now()}_${i}`,
      questionNo: items.length + 1,
      format,
      prompt: cols[0] || `Question ${items.length + 1}`,
      options:
        format === 'mcq' || format === 'multi_select'
          ? {
              A: cols[2] || 'Option A',
              B: cols[3] || 'Option B',
              C: cols[4] || 'Option C',
              D: cols[5] || 'Option D',
            }
          : undefined,
      correctAnswer: (cols[6] || cols[2] || 'A').toUpperCase(),
      explanation: cols[7] || '',
    });
  }
  return items;
}

export function exportLeaderboardToCsv(entries: LeaderboardEntry[], sessionTitle: string): void {
  const headers = [
    'Rank',
    'Student Name',
    'Total Points',
    'Correct Answers',
    'Total Answered',
    'Accuracy %',
    'Current Streak',
    'Best Streak',
    'Avg Response (s)',
    'Fastest Finger (s)',
  ];
  const rows = entries.map((e, index) => {
    const acc = e.answeredCount > 0 ? Math.round((e.correctCount / e.answeredCount) * 100) : 0;
    return [
      String(index + 1),
      `"${(e.displayName || 'Student').replace(/"/g, '""')}"`,
      String(e.totalPoints),
      String(e.correctCount),
      String(e.answeredCount),
      `${acc}%`,
      String(e.currentStreak),
      String(e.bestStreak),
      (e.avgResponseMs / 1000).toFixed(2),
      (e.fastestMs / 1000).toFixed(2),
    ];
  });
  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = sessionTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'leaderboard';
  link.setAttribute('download', `${safeName}_report.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRegisteredStudentsCsv(
  students: RegisteredStudent[],
  leaderboardMap: Map<string, { points: number; rank: number | null }>
): void {
  const headers = ['Name', 'Email', 'Status', 'Current Rank', 'Total Points', 'UID'];
  const rows = students.map((s) => {
    const lb = leaderboardMap.get(s.uid);
    return [
      `"${(s.displayName || 'Student').replace(/"/g, '""')}"`,
      `"${(s.email || '').replace(/"/g, '""')}"`,
      s.status || 'active',
      lb?.rank ? `#${lb.rank}` : '--',
      String(lb?.points ?? 0),
      s.uid,
    ];
  });
  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'pk_english_hub_registered_students.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generateRankCardPng(params: {
  studentName: string;
  rank: number | null;
  points: number;
  streak: number;
  avgSpeedMs: number;
  accuracyPct: number;
}): void {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 520;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0B1220';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#F5B942';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  ctx.fillStyle = '#131D31';
  ctx.fillRect(23, 23, canvas.width - 46, 95);

  ctx.fillStyle = '#F5B942';
  ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('P.K. THE ENGLISH HUB POLL', 52, 70);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '18px "DM Sans", sans-serif';
  ctx.fillText('Live MCQ Quiz Rank Card  ·  रटो नहीं, सीखो!', 52, 100);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.studentName.slice(0, 32), 52, 185);

  ctx.fillStyle = '#10B981';
  ctx.font = 'bold 18px "DM Sans", sans-serif';
  ctx.fillText('VERIFIED LIVE CLASS ACHIEVEMENT', 52, 220);

  const stats = [
    { label: 'LIVE RANK', val: `#${params.rank ?? '--'}`, color: '#F5B942' },
    { label: 'TOTAL SCORE', val: `${params.points} PTS`, color: '#FFFFFF' },
    { label: 'STREAK', val: `${params.streak} 🔥`, color: '#10B981' },
    { label: 'AVG SPEED', val: params.avgSpeedMs ? formatSeconds(params.avgSpeedMs) : '--', color: '#38BDF8' },
  ];

  stats.forEach((st, idx) => {
    const bx = 52 + idx * 204;
    const by = 260;
    ctx.fillStyle = '#131D31';
    ctx.fillRect(bx, by, 188, 145);
    ctx.strokeStyle = '#253553';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, 188, 145);

    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 14px "DM Sans", sans-serif';
    ctx.fillText(st.label, bx + 20, by + 38);

    ctx.fillStyle = st.color;
    ctx.font = 'bold 32px "JetBrains Mono", monospace';
    ctx.fillText(st.val, bx + 20, by + 98);
  });

  ctx.fillStyle = '#94A3B8';
  ctx.font = '16px "DM Sans", sans-serif';
  ctx.fillText(`Accuracy: ${params.accuracyPct}%   ·   Free Live Educational Quiz Portal`, 52, 465);

  const link = document.createElement('a');
  link.download = `pk_english_hub_rank_${params.rank ?? 'card'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
