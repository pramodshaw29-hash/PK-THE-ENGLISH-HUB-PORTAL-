import { getYouTubeThumbnailUrl, parseAnswerOption } from './utils';
import type { ChatMessage } from '../types';

const YT_SETTINGS_LOCAL_KEY = 'pk_yt_owner_settings_v1';

export interface LocalYtOwnerSettings {
  youtubeApiKey: string;
  channelInput: string;
  ytPollIntervalSec: 6 | 10 | 15;
  mirrorDuringPollOff: boolean;
}

export function loadLocalYtSettings(): Partial<LocalYtOwnerSettings> {
  try {
    const raw = localStorage.getItem(YT_SETTINGS_LOCAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<LocalYtOwnerSettings>;
    if (!parsed || typeof parsed !== 'object') return {};
    return {
      youtubeApiKey: typeof parsed.youtubeApiKey === 'string' ? parsed.youtubeApiKey.trim() : undefined,
      channelInput: typeof parsed.channelInput === 'string' ? parsed.channelInput : undefined,
      ytPollIntervalSec:
        parsed.ytPollIntervalSec === 6 || parsed.ytPollIntervalSec === 10 || parsed.ytPollIntervalSec === 15
          ? parsed.ytPollIntervalSec
          : undefined,
      mirrorDuringPollOff:
        typeof parsed.mirrorDuringPollOff === 'boolean' ? parsed.mirrorDuringPollOff : undefined,
    };
  } catch {
    return {};
  }
}

export function saveLocalYtSettings(settings: LocalYtOwnerSettings): void {
  try {
    localStorage.setItem(
      YT_SETTINGS_LOCAL_KEY,
      JSON.stringify({
        youtubeApiKey: settings.youtubeApiKey.trim(),
        channelInput: settings.channelInput.trim(),
        ytPollIntervalSec: settings.ytPollIntervalSec,
        mirrorDuringPollOff: settings.mirrorDuringPollOff,
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function sanitizeApiKey(raw: string): string {
  return raw.trim().replace(/\s+/g, '');
}

export interface SanitizedChannelTarget {
  kind: 'handle' | 'channelId';
  value: string;
  displayHandle: string;
  canonicalUrl: string;
}

/**
 * Strips ?si=... query parameters, #fragments, trailing slashes, and leading @ before API calls.
 * Supports @handle (forHandle), UC... channel ID (id), and pasted YouTube channel URLs.
 */
export function sanitizeChannelInput(raw: string): SanitizedChannelTarget | null {
  let cleaned = (raw || '').trim();
  if (!cleaned) return null;

  // Strip query string and hash fragment safely even for non-URL inputs
  cleaned = cleaned.split('#')[0].split('?')[0].replace(/\/+$/, '').trim();
  if (!cleaned) return null;

  // Direct UC... Channel ID
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(cleaned)) {
    return {
      kind: 'channelId',
      value: cleaned,
      displayHandle: cleaned,
      canonicalUrl: `https://www.youtube.com/channel/${cleaned}`,
    };
  }

  // Try parsing as a full or partial URL
  const maybeUrl =
    /^https?:\/\//i.test(cleaned) || /youtube\.com/i.test(cleaned)
      ? cleaned.startsWith('http')
        ? cleaned
        : `https://${cleaned}`
      : null;

  if (maybeUrl) {
    try {
      const url = new URL(maybeUrl);
      const parts = url.pathname.split('/').filter(Boolean);

      const channelIdx = parts.findIndex((p) => p.toLowerCase() === 'channel');
      if (channelIdx >= 0 && parts[channelIdx + 1]) {
        const cid = parts[channelIdx + 1].trim();
        if (/^UC[a-zA-Z0-9_-]{10,}$/.test(cid)) {
          return {
            kind: 'channelId',
            value: cid,
            displayHandle: cid,
            canonicalUrl: `https://www.youtube.com/channel/${cid}`,
          };
        }
      }

      const handlePart = parts.find((p) => p.startsWith('@'));
      if (handlePart) {
        const noAt = handlePart.replace(/^@+/, '').trim();
        if (noAt) {
          return {
            kind: 'handle',
            value: noAt,
            displayHandle: `@${noAt}`,
            canonicalUrl: `https://www.youtube.com/@${noAt}`,
          };
        }
      }

      // /c/name, /user/name, or /customname
      const skip = new Set(['c', 'user', 'live', 'featured', 'videos', 'streams', 'shorts', 'playlists']);
      const fallback = parts.find((p) => !skip.has(p.toLowerCase()));
      if (fallback) {
        const noAt = fallback.replace(/^@+/, '').trim();
        if (noAt) {
          return {
            kind: 'handle',
            value: noAt,
            displayHandle: `@${noAt}`,
            canonicalUrl: `https://www.youtube.com/@${noAt}`,
          };
        }
      }
    } catch {
      // fall through to bare handle sanitization
    }
  }

  // Bare @handle or plain handle text
  const noAt = cleaned.replace(/^@+/, '').replace(/\/+$/, '').trim();
  if (!noAt) return null;
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(noAt)) {
    return {
      kind: 'channelId',
      value: noAt,
      displayHandle: noAt,
      canonicalUrl: `https://www.youtube.com/channel/${noAt}`,
    };
  }

  return {
    kind: 'handle',
    value: noAt,
    displayHandle: `@${noAt}`,
    canonicalUrl: `https://www.youtube.com/@${noAt}`,
  };
}

interface SafeJsonResult {
  ok: boolean;
  status: number;
  data: Record<string, unknown> | null;
  errorCode: string;
  reason: string;
}

async function safeFetchYouTubeJson(url: string): Promise<SafeJsonResult> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET' });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorCode: 'networkError',
      reason: `Network Error: ${err instanceof Error ? err.message : 'Unable to reach googleapis.com'}`,
    };
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const text = await response.text();

  if (!contentType.includes('application/json')) {
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 140);
    return {
      ok: false,
      status: response.status,
      data: null,
      errorCode: 'nonJsonResponse',
      reason: `HTTP ${response.status} — Expected JSON but received "${contentType || 'unknown'}": ${preview || '(empty body)'}`,
    };
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    return {
      ok: false,
      status: response.status,
      data: null,
      errorCode: 'jsonParseError',
      reason: `HTTP ${response.status} — Failed to parse JSON response from YouTube API.`,
    };
  }

  if (!response.ok || (parsed && 'error' in parsed)) {
    const errObj = (parsed?.error || {}) as {
      code?: number;
      message?: string;
      status?: string;
      errors?: Array<{ reason?: string; message?: string }>;
    };
    const firstReason = errObj.errors?.[0]?.reason || errObj.status || `http_${response.status}`;
    const message = errObj.message || errObj.errors?.[0]?.message || response.statusText || 'YouTube API error';
    return {
      ok: false,
      status: response.status || errObj.code || 400,
      data: parsed,
      errorCode: firstReason,
      reason: `${response.status || errObj.code || 400} ${firstReason}: ${message}`,
    };
  }

  return {
    ok: true,
    status: response.status,
    data: parsed,
    errorCode: '',
    reason: '',
  };
}

export interface ChannelValidationResult {
  ok: boolean;
  status: number;
  errorCode?: string;
  reason?: string;
  quotaUnits: number;
  channel?: {
    channelId: string;
    channelTitle: string;
    channelHandle: string;
    channelUrl: string;
    avatarUrl: string;
  };
}

export async function validateChannelDirect(
  channelInput: string,
  rawApiKey: string
): Promise<ChannelValidationResult> {
  const cleanKey = sanitizeApiKey(rawApiKey);
  if (!cleanKey) {
    return {
      ok: false,
      status: 400,
      errorCode: 'missingKey',
      reason: 'Please paste a valid YouTube Data API v3 Key.',
      quotaUnits: 0,
    };
  }

  const target = sanitizeChannelInput(channelInput);
  if (!target) {
    return {
      ok: false,
      status: 400,
      errorCode: 'invalidChannel',
      reason: 'Please enter a valid YouTube Channel URL, @handle, or UC... Channel ID.',
      quotaUnits: 0,
    };
  }

  const queryParam =
    target.kind === 'channelId'
      ? `id=${encodeURIComponent(target.value)}`
      : `forHandle=${encodeURIComponent(target.value)}`;
  const url = `https://www.googleapis.com/youtube/v3/channels?part=snippet&${queryParam}&key=${encodeURIComponent(cleanKey)}`;

  const res = await safeFetchYouTubeJson(url);
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      errorCode: res.errorCode,
      reason: res.reason,
      quotaUnits: 1,
    };
  }

  const items = (res.data?.items || []) as Array<{
    id?: string;
    snippet?: {
      title?: string;
      customUrl?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;

  if (!Array.isArray(items) || items.length === 0) {
    return {
      ok: false,
      status: 404,
      errorCode: 'channelNotFound',
      reason: `404 channelNotFound: No YouTube channel found for "${target.displayHandle}". Check spelling or try the UC... Channel ID.`,
      quotaUnits: 1,
    };
  }

  const ch = items[0];
  const sn = ch.snippet || {};
  const customUrl = sn.customUrl
    ? sn.customUrl.startsWith('@')
      ? sn.customUrl
      : `@${sn.customUrl.replace(/^@+/, '')}`
    : target.displayHandle;
  const avatarUrl =
    sn.thumbnails?.high?.url || sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url || '';

  return {
    ok: true,
    status: res.status,
    quotaUnits: 1,
    channel: {
      channelId: ch.id || '',
      channelTitle: sn.title || 'P.K. THE ENGLISH HUB',
      channelHandle: customUrl,
      channelUrl: target.kind === 'channelId' && ch.id
        ? `https://www.youtube.com/channel/${ch.id}`
        : `https://www.youtube.com/${customUrl}`,
      avatarUrl,
    },
  };
}

export interface VideoLiveDetailsResult {
  ok: boolean;
  status: number;
  errorCode?: string;
  reason?: string;
  quotaUnits: number;
  videoId: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  liveBroadcastContent?: 'live' | 'upcoming' | 'none';
  activeLiveChatId?: string;
}

export async function fetchVideoLiveDetailsDirect(
  videoId: string,
  rawApiKey: string
): Promise<VideoLiveDetailsResult> {
  const cleanKey = sanitizeApiKey(rawApiKey);
  const cleanVid = (videoId || '').trim();
  if (!cleanVid) {
    return {
      ok: false,
      status: 400,
      errorCode: 'noVideo',
      reason: 'No valid YouTube Video ID found. Paste a YouTube Live URL or 11-character ID.',
      quotaUnits: 0,
      videoId: '',
    };
  }
  if (!cleanKey) {
    return {
      ok: false,
      status: 400,
      errorCode: 'missingKey',
      reason: 'No YouTube Data API v3 Key configured.',
      quotaUnits: 0,
      videoId: cleanVid,
    };
  }

  const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails&id=${encodeURIComponent(cleanVid)}&key=${encodeURIComponent(cleanKey)}`;
  const res = await safeFetchYouTubeJson(url);
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      errorCode: res.errorCode,
      reason: res.reason,
      quotaUnits: 1,
      videoId: cleanVid,
    };
  }

  const items = (res.data?.items || []) as Array<{
    snippet?: {
      title?: string;
      description?: string;
      liveBroadcastContent?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
      };
    };
    liveStreamingDetails?: {
      activeLiveChatId?: string;
      actualStartTime?: string;
      actualEndTime?: string;
    };
  }>;

  if (!Array.isArray(items) || items.length === 0) {
    return {
      ok: false,
      status: 404,
      errorCode: 'videoNotFound',
      reason: `404 videoNotFound: YouTube video "${cleanVid}" was not found or is private.`,
      quotaUnits: 1,
      videoId: cleanVid,
    };
  }

  const item = items[0];
  const sn = item.snippet || {};
  const details = item.liveStreamingDetails || {};
  const rawBroadcast = (sn.liveBroadcastContent || 'none').toLowerCase();
  const liveBroadcastContent: 'live' | 'upcoming' | 'none' =
    rawBroadcast === 'live' ? 'live' : rawBroadcast === 'upcoming' ? 'upcoming' : 'none';
  const activeLiveChatId = (details.activeLiveChatId || '').trim();

  return {
    ok: true,
    status: res.status,
    quotaUnits: 1,
    videoId: cleanVid,
    title: sn.title || '',
    description: sn.description || '',
    thumbnailUrl:
      sn.thumbnails?.high?.url || sn.thumbnails?.medium?.url || getYouTubeThumbnailUrl(cleanVid),
    liveBroadcastContent,
    activeLiveChatId,
  };
}

export interface LiveChatFetchResult {
  ok: boolean;
  status: number;
  errorCode?: string;
  reason?: string;
  quotaUnits: number;
  nextPageToken: string;
  pollingIntervalMillis: number;
  messages: ChatMessage[];
}

export async function fetchLiveChatMessagesDirect(params: {
  activeLiveChatId: string;
  apiKey: string;
  pageToken?: string;
}): Promise<LiveChatFetchResult> {
  const cleanKey = sanitizeApiKey(params.apiKey);
  const chatId = (params.activeLiveChatId || '').trim();
  if (!chatId) {
    return {
      ok: false,
      status: 400,
      errorCode: 'noChatId',
      reason: 'Missing activeLiveChatId for this YouTube video.',
      quotaUnits: 0,
      nextPageToken: '',
      pollingIntervalMillis: 10000,
      messages: [],
    };
  }
  if (!cleanKey) {
    return {
      ok: false,
      status: 400,
      errorCode: 'missingKey',
      reason: 'Missing YouTube Data API v3 Key.',
      quotaUnits: 0,
      nextPageToken: '',
      pollingIntervalMillis: 10000,
      messages: [],
    };
  }

  let url = `https://www.googleapis.com/youtube/v3/liveChat/messages?liveChatId=${encodeURIComponent(chatId)}&part=snippet,authorDetails&key=${encodeURIComponent(cleanKey)}`;
  if (params.pageToken) {
    url += `&pageToken=${encodeURIComponent(params.pageToken)}`;
  }

  const res = await safeFetchYouTubeJson(url);
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      errorCode: res.errorCode,
      reason: res.reason,
      quotaUnits: 5,
      nextPageToken: params.pageToken || '',
      pollingIntervalMillis: 15000,
      messages: [],
    };
  }

  const items = (res.data?.items || []) as Array<{
    id?: string;
    snippet?: {
      displayMessage?: string;
      publishedAt?: string;
      textMessageDetails?: { messageText?: string };
    };
    authorDetails?: {
      channelId?: string;
      displayName?: string;
      profileImageUrl?: string;
    };
  }>;

  const messages: ChatMessage[] = items
    .map((item) => {
      const text =
        (item.snippet?.displayMessage || item.snippet?.textMessageDetails?.messageText || '').trim();
      if (!item.id || !text) return null;
      return {
        id: item.id,
        author: (item.authorDetails?.displayName || 'YT Viewer').slice(0, 100),
        authorChannelId: item.authorDetails?.channelId || '',
        avatarUrl: item.authorDetails?.profileImageUrl || '',
        text: text.slice(0, 400),
        parsedOption: parseAnswerOption(text),
        publishedAt: item.snippet?.publishedAt || new Date().toISOString(),
      } as ChatMessage;
    })
    .filter((m): m is ChatMessage => m !== null);

  const pollingIntervalMillis =
    typeof res.data?.pollingIntervalMillis === 'number' && res.data.pollingIntervalMillis > 0
      ? res.data.pollingIntervalMillis
      : 10000;

  return {
    ok: true,
    status: res.status,
    quotaUnits: 5,
    nextPageToken: typeof res.data?.nextPageToken === 'string' ? res.data.nextPageToken : '',
    pollingIntervalMillis,
    messages,
  };
}
