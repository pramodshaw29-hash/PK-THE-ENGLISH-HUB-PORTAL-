import { BRAND_EMBLEM_URL, type ChannelConfig } from '../types';

/**
 * Clean empty channel configuration — zero dummy videos, zero fake shorts, zero fake students.
 */
export const DEFAULT_CHANNEL_CONFIG: ChannelConfig = {
  channelTitle: 'P.K. THE ENGLISH HUB',
  channelHandle: '@pktheenglishhub',
  channelUrl: 'https://www.youtube.com/@pktheenglishhub',
  avatarUrl: BRAND_EMBLEM_URL,
  subscriberCount: 'Live Educational Quiz Portal',
  activeVideoId: '',
  activeSessionId: 'pk_live_session_main',
  syncMode: 'manual',
  liveVideos: [],
  latestVideos: [],
  shorts: [],
};
