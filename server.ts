import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// In-memory cache for activeLiveChatId per videoId to save YouTube Data API quota
const liveChatIdCache = new Map<string, { chatId: string; cachedAt: number }>();

function extractVideoId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (url.hostname.includes('youtu.be')) {
      return url.pathname.replace('/', '').slice(0, 11);
    }
    const vParam = url.searchParams.get('v');
    if (vParam) return vParam.slice(0, 11);
    const parts = url.pathname.split('/').filter(Boolean);
    const liveIdx = parts.indexOf('live');
    if (liveIdx >= 0 && parts[liveIdx + 1]) return parts[liveIdx + 1].slice(0, 11);
    const shortsIdx = parts.indexOf('shorts');
    if (shortsIdx >= 0 && parts[shortsIdx + 1]) return parts[shortsIdx + 1].slice(0, 11);
    const embedIdx = parts.indexOf('embed');
    if (embedIdx >= 0 && parts[embedIdx + 1]) return parts[embedIdx + 1].slice(0, 11);
  } catch {
    // ignore malformed URL
  }
  return '';
}

function parseChannelIdentifier(input: string): { type: 'id' | 'handle' | 'username'; value: string } {
  const trimmed = (input || '').trim();
  if (!trimmed) return { type: 'handle', value: 'pktheenglishhub' };
  if (trimmed.startsWith('UC') && trimmed.length >= 20 && !trimmed.includes('/')) {
    return { type: 'id', value: trimmed };
  }
  if (trimmed.startsWith('@')) {
    return { type: 'handle', value: trimmed.slice(1).split('/')[0] };
  }
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0]?.startsWith('@')) {
      return { type: 'handle', value: parts[0].slice(1) };
    }
    if (parts[0] === 'channel' && parts[1]) {
      return { type: 'id', value: parts[1] };
    }
    if ((parts[0] === 'c' || parts[0] === 'user') && parts[1]) {
      return { type: 'username', value: parts[1] };
    }
    if (parts[0]) {
      return { type: 'handle', value: parts[0].replace(/^@/, '') };
    }
  } catch {
    // plain string handle
  }
  return { type: 'handle', value: trimmed.replace(/^@/, '') };
}

function formatSubscriberCount(raw: string | undefined): string {
  const num = Number(raw || '0');
  if (!Number.isFinite(num) || num <= 0) return 'Live Quiz Community';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2).replace(/\.00$/, '')}M Subscribers`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K Subscribers`;
  return `${num} Subscribers`;
}

function parseIsoDurationSeconds(iso: string | undefined): number {
  if (!iso) return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

function parseAnswerOptionFromChat(text: string): 'A' | 'B' | 'C' | 'D' | null {
  const cleaned = text.trim().toUpperCase();
  if (!cleaned) return null;
  const exactMatch = cleaned.match(/^[\[\(\s]*([ABCD])[\]\)\.\!\:\-\s]*$/);
  if (exactMatch) return exactMatch[1] as 'A' | 'B' | 'C' | 'D';
  const prefixMatch = cleaned.match(
    /^(?:OPTION|OPT|ANS|ANSWER|CHOICE)[\s:\-\.]*([ABCD])(?:\s+(?:SIR|MAM|MA'AM|JI|PK\s+SIR|CORRECT|HOGA|HAI|PLEASE|PLS))?[\.\!\)\s]*$/
  );
  if (prefixMatch) return prefixMatch[1] as 'A' | 'B' | 'C' | 'D';
  const suffixMatch = cleaned.match(
    /^[\[\(]?([ABCD])[\]\)\.\!\:\-]*(?:\s+(?:OPTION|OPT|ANS|ANSWER|SIR|MAM|MA'AM|JI|PK\s+SIR|CORRECT|HOGA|HAI|PLEASE|PLS))[\.\!\)\s]*$/
  );
  if (suffixMatch) return suffixMatch[1] as 'A' | 'B' | 'C' | 'D';
  return null;
}

function parseYouTubeError(status: number, data: Record<string, unknown>, fallbackMsg: string): { errorCode: string; reason: string } {
  const errObj = (data.error || {}) as {
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
  const apiReason = errObj.errors?.[0]?.reason || '';
  const message = errObj.message || fallbackMsg;
  if (apiReason === 'quotaExceeded' || apiReason === 'dailyLimitExceeded' || message.toLowerCase().includes('quota')) {
    return { errorCode: 'quotaExceeded', reason: message };
  }
  if (apiReason === 'liveChatDisabled' || apiReason === 'liveChatEnded' || message.toLowerCase().includes('chat')) {
    return { errorCode: apiReason || 'liveChatDisabled', reason: message };
  }
  if (status === 403 || apiReason === 'forbidden') {
    return { errorCode: 'forbidden', reason: message };
  }
  return { errorCode: apiReason || `http_${status}`, reason: message };
}

async function fetchJson(url: string): Promise<{ status: number; data: Record<string, unknown> }> {
  const resp = await fetch(url);
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: resp.status, data };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Sync YouTube Channel + Live Streams + Videos + Shorts
  app.post('/api/youtube/sync', async (req, res) => {
    try {
      const channelInput = String(req.body?.channelInput || '@pktheenglishhub');
      const activeVideoInput = String(req.body?.activeVideoInput || '');
      const headerKey = String(req.headers['x-youtube-api-key'] || '').trim();
      const apiKey = headerKey || (process.env.YOUTUBE_API_KEY || '').trim();

      const activeVideoId = extractVideoId(activeVideoInput);
      const parsedChannel = parseChannelIdentifier(channelInput);

      // If no API key is configured, attempt oEmbed for activeVideoId + graceful fallback
      if (!apiKey) {
        let oembedTitle = '';
        let oembedAuthor = '';
        if (activeVideoId) {
          try {
            const oe = await fetch(
              `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${activeVideoId}`)}&format=json`
            );
            if (oe.ok) {
              const oeData = (await oe.json()) as { title?: string; author_name?: string };
              oembedTitle = oeData.title || '';
              oembedAuthor = oeData.author_name || '';
            }
          } catch {
            // ignore oEmbed failure
          }
        }
        return res.json({
          ok: true,
          syncMode: 'fallback',
          reason: 'No YouTube Data API v3 Key configured. Loaded manual/oEmbed channel mode.',
          channel: {
            channelId: parsedChannel.type === 'id' ? parsedChannel.value : '',
            channelTitle: oembedAuthor || 'P.K. THE ENGLISH HUB',
            channelHandle: `@${parsedChannel.value}`,
            channelUrl: channelInput.startsWith('http')
              ? channelInput
              : `https://www.youtube.com/@${parsedChannel.value}`,
            avatarUrl: '/src/assets/images/pk_hub_emblem_1797583082058.jpg',
            subscriberCount: 'Live Quiz Community',
            activeVideoId,
            activeVideoTitle: oembedTitle,
            liveVideos: activeVideoId
              ? [
                  {
                    videoId: activeVideoId,
                    title: oembedTitle || 'Live English Grammar & Vocabulary Poll Class',
                    thumbnailUrl: `https://i.ytimg.com/vi/${activeVideoId}/hqdefault.jpg`,
                    publishedAt: new Date().toISOString(),
                    status: 'live',
                    description: 'Connected via Direct Video Link. Join live and vote A, B, C, or D!'
                  }
                ]
              : [],
            latestVideos: [],
            shorts: []
          }
        });
      }

      // 1. Fetch channel details
      const channelParam =
        parsedChannel.type === 'id'
          ? `id=${encodeURIComponent(parsedChannel.value)}`
          : parsedChannel.type === 'username'
            ? `forUsername=${encodeURIComponent(parsedChannel.value)}`
            : `forHandle=${encodeURIComponent(parsedChannel.value)}`;

      const chUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&${channelParam}&key=${encodeURIComponent(apiKey)}`;
      const chResp = await fetchJson(chUrl);
      const items = (chResp.data.items as Array<Record<string, unknown>>) || [];

      if (chResp.status !== 200 || items.length === 0) {
        const ytErr = (chResp.data.error as { message?: string })?.message || 'Channel not found or API quota exceeded.';
        return res.json({
          ok: true,
          syncMode: 'fallback',
          reason: ytErr,
          channel: {
            channelId: '',
            channelTitle: 'P.K. THE ENGLISH HUB',
            channelHandle: `@${parsedChannel.value}`,
            channelUrl: channelInput.startsWith('http')
              ? channelInput
              : `https://www.youtube.com/@${parsedChannel.value}`,
            avatarUrl: '/src/assets/images/pk_hub_emblem_1797583082058.jpg',
            subscriberCount: 'API Fallback Mode',
            activeVideoId,
            liveVideos: activeVideoId
              ? [
                  {
                    videoId: activeVideoId,
                    title: 'Live English Class & Poll Session',
                    thumbnailUrl: `https://i.ytimg.com/vi/${activeVideoId}/hqdefault.jpg`,
                    publishedAt: new Date().toISOString(),
                    status: 'live',
                    description: 'Direct Video ID mode active.'
                  }
                ]
              : [],
            latestVideos: [],
            shorts: []
          }
        });
      }

      const ch = items[0];
      const snippet = (ch.snippet || {}) as Record<string, unknown>;
      const stats = (ch.statistics || {}) as Record<string, unknown>;
      const contentDetails = (ch.contentDetails || {}) as { relatedPlaylists?: { uploads?: string } };
      const thumbnails = (snippet.thumbnails || {}) as Record<string, { url?: string }>;
      const channelId = String(ch.id || '');
      const uploadsPlaylistId = contentDetails?.relatedPlaylists?.uploads || '';

      // 2. Fetch live streams + upcoming streams + uploads in parallel
      const liveSearchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${encodeURIComponent(channelId)}&eventType=live&type=video&maxResults=4&key=${encodeURIComponent(apiKey)}`;
      const upcomingSearchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${encodeURIComponent(channelId)}&eventType=upcoming&type=video&maxResults=4&key=${encodeURIComponent(apiKey)}`;
      const uploadsUrl = uploadsPlaylistId
        ? `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=16&key=${encodeURIComponent(apiKey)}`
        : '';

      const [liveRes, upcomingRes, uploadsRes] = await Promise.all([
        fetchJson(liveSearchUrl),
        fetchJson(upcomingSearchUrl),
        uploadsUrl ? fetchJson(uploadsUrl) : Promise.resolve({ status: 200, data: { items: [] } })
      ]);

      const liveItems = ((liveRes.data.items as Array<Record<string, unknown>>) || []).map((item) => {
        const idObj = (item.id || {}) as { videoId?: string };
        const sn = (item.snippet || {}) as Record<string, unknown>;
        const th = (sn.thumbnails || {}) as Record<string, { url?: string }>;
        return {
          videoId: String(idObj.videoId || ''),
          title: String(sn.title || 'Live Class'),
          description: String(sn.description || ''),
          thumbnailUrl: th.high?.url || th.medium?.url || '',
          publishedAt: String(sn.publishedAt || ''),
          status: 'live' as const
        };
      });

      const upcomingItems = ((upcomingRes.data.items as Array<Record<string, unknown>>) || []).map((item) => {
        const idObj = (item.id || {}) as { videoId?: string };
        const sn = (item.snippet || {}) as Record<string, unknown>;
        const th = (sn.thumbnails || {}) as Record<string, { url?: string }>;
        return {
          videoId: String(idObj.videoId || ''),
          title: String(sn.title || 'Upcoming Live Class'),
          description: String(sn.description || ''),
          thumbnailUrl: th.high?.url || th.medium?.url || '',
          publishedAt: String(sn.publishedAt || ''),
          status: 'upcoming' as const
        };
      });

      // Collect video IDs from uploads + activeVideoId to inspect duration & liveStreamingDetails
      const uploadIds = ((uploadsRes.data.items as Array<Record<string, unknown>>) || [])
        .map((it) => String(((it.contentDetails || {}) as { videoId?: string }).videoId || ''))
        .filter(Boolean);
      const allCheckIds = Array.from(new Set([...(activeVideoId ? [activeVideoId] : []), ...uploadIds])).slice(0, 20);

      let latestVideos: Array<Record<string, unknown>> = [];
      let shorts: Array<Record<string, unknown>> = [];
      let pastLives: Array<Record<string, unknown>> = [];
      let activeVideoMeta: Record<string, unknown> | null = null;

      if (allCheckIds.length > 0) {
        const vidsUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,liveStreamingDetails,statistics&id=${encodeURIComponent(allCheckIds.join(','))}&key=${encodeURIComponent(apiKey)}`;
        const vidsRes = await fetchJson(vidsUrl);
        const vidList = (vidsRes.data.items as Array<Record<string, unknown>>) || [];

        for (const v of vidList) {
          const vid = String(v.id || '');
          const sn = (v.snippet || {}) as Record<string, unknown>;
          const cd = (v.contentDetails || {}) as { duration?: string };
          const lsd = (v.liveStreamingDetails || {}) as { actualStartTime?: string; actualEndTime?: string; concurrentViewers?: string };
          const th = (sn.thumbnails || {}) as Record<string, { url?: string }>;
          const thumb = th.high?.url || th.medium?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
          const durationSec = parseIsoDurationSeconds(cd.duration);
          const title = String(sn.title || '');
          const description = String(sn.description || '');
          const publishedAt = String(sn.publishedAt || '');

          const item = {
            videoId: vid,
            title,
            description,
            thumbnailUrl: thumb,
            publishedAt,
            durationSec
          };

          if (vid === activeVideoId) {
            activeVideoMeta = {
              ...item,
              status: lsd.actualStartTime && !lsd.actualEndTime ? 'live' : 'past'
            };
          }

          if (lsd.actualStartTime && lsd.actualEndTime) {
            pastLives.push({ ...item, status: 'past' });
          } else if ((durationSec > 0 && durationSec <= 62) || title.toLowerCase().includes('#shorts')) {
            shorts.push(item);
          } else if (!liveItems.some((l) => l.videoId === vid) && !upcomingItems.some((u) => u.videoId === vid)) {
            latestVideos.push(item);
          }
        }
      }

      const combinedLive = [
        ...(activeVideoMeta && !liveItems.some((l) => l.videoId === activeVideoId) ? [activeVideoMeta] : []),
        ...liveItems,
        ...upcomingItems,
        ...pastLives.slice(0, 4)
      ].slice(0, 10);

      const resolvedActiveVideoId = activeVideoId || liveItems[0]?.videoId || combinedLive[0]?.videoId || '';

      return res.json({
        ok: true,
        syncMode: 'api',
        channel: {
          channelId,
          channelTitle: String(snippet.title || 'P.K. THE ENGLISH HUB'),
          channelHandle: String(snippet.customUrl || `@${parsedChannel.value}`),
          channelUrl: `https://www.youtube.com/${String(snippet.customUrl || `channel/${channelId}`)}`,
          avatarUrl: thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || '',
          subscriberCount: formatSubscriberCount(String(stats.subscriberCount || '')),
          activeVideoId: resolvedActiveVideoId,
          activeVideoTitle: String((activeVideoMeta as { title?: string } | null)?.title || liveItems[0]?.title || ''),
          activeVideoDescription: String((activeVideoMeta as { description?: string } | null)?.description || liveItems[0]?.description || ''),
          liveVideos: combinedLive,
          latestVideos: latestVideos.slice(0, 12),
          shorts: shorts.slice(0, 12)
        }
      });
    } catch (err) {
      return res.status(500).json({ ok: false, reason: err instanceof Error ? err.message : 'YouTube sync failed' });
    }
  });

  // Fetch single YouTube video metadata + lightweight SCHEDULED -> LIVE status check (1 quota unit)
  app.post('/api/youtube/video', async (req, res) => {
    try {
      const videoId = extractVideoId(String(req.body?.videoInput || ''));
      if (!videoId) return res.status(400).json({ ok: false, reason: 'Invalid YouTube Video URL or ID' });
      const headerKey = String(req.headers['x-youtube-api-key'] || '').trim();
      const apiKey = headerKey || (process.env.YOUTUBE_API_KEY || '').trim();

      if (apiKey) {
        const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
        const resp = await fetchJson(url);
        if (resp.status !== 200) {
          const parsedErr = parseYouTubeError(resp.status, resp.data, 'YouTube API error checking stream status.');
          return res.json({
            ok: false,
            videoId,
            errorCode: parsedErr.errorCode,
            reason: parsedErr.reason,
            quotaUnits: 1,
          });
        }
        const items = (resp.data.items as Array<Record<string, unknown>>) || [];
        if (items[0]) {
          const sn = (items[0].snippet || {}) as Record<string, unknown>;
          const lsd = (items[0].liveStreamingDetails || {}) as {
            activeLiveChatId?: string;
            actualStartTime?: string;
            actualEndTime?: string;
            scheduledStartTime?: string;
          };
          if (lsd.activeLiveChatId) {
            liveChatIdCache.set(videoId, { chatId: lsd.activeLiveChatId, cachedAt: Date.now() });
          }
          const isLiveNow = Boolean(
            sn.liveBroadcastContent === 'live' ||
              (lsd.actualStartTime && !lsd.actualEndTime)
          );
          const isEnded = Boolean(lsd.actualEndTime);
          return res.json({
            ok: true,
            videoId,
            title: String(sn.title || ''),
            description: String(sn.description || ''),
            liveBroadcastContent: String(sn.liveBroadcastContent || 'none'),
            isLiveNow,
            isEnded,
            activeLiveChatId: lsd.activeLiveChatId || '',
            quotaUnits: 1,
          });
        }
        return res.json({
          ok: true,
          videoId,
          isLiveNow: false,
          isEnded: false,
          activeLiveChatId: '',
          quotaUnits: 1,
        });
      }

      // oEmbed fallback (0 YouTube Data API quota units)
      const oe = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`
      );
      if (oe.ok) {
        const oeData = (await oe.json()) as { title?: string; author_name?: string };
        return res.json({
          ok: true,
          videoId,
          title: oeData.title || `YouTube Video (${videoId})`,
          description: `Channel: ${oeData.author_name || 'P.K. THE ENGLISH HUB'}`,
          isLiveNow: false,
          isEnded: false,
          activeLiveChatId: '',
          quotaUnits: 0,
        });
      }

      return res.json({
        ok: true,
        videoId,
        title: `Live Class (${videoId})`,
        description: 'Connected via direct YouTube Video ID.',
        isLiveNow: false,
        isEnded: false,
        activeLiveChatId: '',
        quotaUnits: 0,
      });
    } catch (err) {
      return res.status(500).json({ ok: false, reason: err instanceof Error ? err.message : 'Failed to inspect video' });
    }
  });

  // Poll YouTube Live Chat messages (Single-Poller: called ONLY by authenticated Owner browser)
  app.post('/api/youtube/livechat', async (req, res) => {
    try {
      const videoId = extractVideoId(String(req.body?.videoId || ''));
      const pageToken = String(req.body?.pageToken || '');
      const headerKey = String(req.headers['x-youtube-api-key'] || '').trim();
      const apiKey = headerKey || (process.env.YOUTUBE_API_KEY || '').trim();

      if (!videoId) {
        return res.json({ ok: false, errorCode: 'noVideo', reason: 'No active YouTube Video ID configured.', quotaUnits: 0 });
      }
      if (!apiKey) {
        return res.json({
          ok: false,
          errorCode: 'noApiKey',
          reason: 'YouTube Data API v3 Key not configured (Portal Chat + Website Poll running normally).',
          quotaUnits: 0,
        });
      }

      let quotaUsed = 0;
      let chatId = '';
      const cached = liveChatIdCache.get(videoId);
      if (cached && Date.now() - cached.cachedAt < 180_000) {
        chatId = cached.chatId;
      } else {
        quotaUsed += 1;
        const vUrl = `https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
        const vRes = await fetchJson(vUrl);
        if (vRes.status !== 200) {
          const parsedErr = parseYouTubeError(vRes.status, vRes.data, 'Failed to read stream details.');
          return res.json({ ok: false, errorCode: parsedErr.errorCode, reason: parsedErr.reason, quotaUnits: quotaUsed });
        }
        const items = (vRes.data.items as Array<Record<string, unknown>>) || [];
        const lsd = (items[0]?.liveStreamingDetails || {}) as { activeLiveChatId?: string };
        chatId = lsd.activeLiveChatId || '';
        if (chatId) {
          liveChatIdCache.set(videoId, { chatId, cachedAt: Date.now() });
        }
      }

      if (!chatId) {
        return res.json({
          ok: false,
          errorCode: 'liveChatDisabled',
          reason: 'No active YouTube Live Chat found on this video right now.',
          quotaUnits: quotaUsed,
        });
      }

      quotaUsed += 5;
      const chatUrl = `https://www.googleapis.com/youtube/v3/liveChat/messages?liveChatId=${encodeURIComponent(chatId)}&part=snippet,authorDetails&maxResults=75${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}&key=${encodeURIComponent(apiKey)}`;
      const chatRes = await fetchJson(chatUrl);

      if (chatRes.status !== 200) {
        const parsedErr = parseYouTubeError(chatRes.status, chatRes.data, 'Live chat fetch failed.');
        if (parsedErr.errorCode === 'liveChatEnded' || parsedErr.errorCode === 'liveChatDisabled') {
          liveChatIdCache.delete(videoId);
        }
        return res.json({ ok: false, errorCode: parsedErr.errorCode, reason: parsedErr.reason, quotaUnits: quotaUsed });
      }

      const rawMessages = (chatRes.data.items as Array<Record<string, unknown>>) || [];
      const messages = rawMessages.map((msg) => {
        const sn = (msg.snippet || {}) as Record<string, unknown>;
        const author = (msg.authorDetails || {}) as Record<string, unknown>;
        const text = String(sn.displayMessage || '');
        return {
          id: String(msg.id || ''),
          author: String(author.displayName || 'Student'),
          authorChannelId: String(author.channelId || ''),
          avatarUrl: String(author.profileImageUrl || ''),
          text,
          parsedOption: parseAnswerOptionFromChat(text),
          publishedAt: String(sn.publishedAt || new Date().toISOString())
        };
      });

      return res.json({
        ok: true,
        activeLiveChatId: chatId,
        nextPageToken: String(chatRes.data.nextPageToken || ''),
        pollingIntervalMillis: Math.max(5000, Number(chatRes.data.pollingIntervalMillis || 10000)),
        quotaUnits: quotaUsed,
        messages
      });
    } catch (err) {
      return res.status(500).json({ ok: false, errorCode: 'serverError', reason: err instanceof Error ? err.message : 'Live chat poll error', quotaUnits: 0 });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
