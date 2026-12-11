import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import type {
  CheerEvent,
  ClientMessage,
  ClientRole,
  QueueItem,
  RoomState,
  ServerMessage,
  YouTubeSong,
} from './src/types/karaoke.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

// ---------------------------------------------------------------------------
// Curated Vietnamese & International Karaoke Catalog (Fallback + Quick Seeds)
// ---------------------------------------------------------------------------
const CURATED_CATALOG: Record<string, YouTubeSong[]> = {
  trending: [
    {
      videoId: 'xypzMU5mMPY',
      title: 'Sơn Tùng M-TP - Chúng Ta Của Hiện Tại (Karaoke Beat Chuẩn)',
      channel: 'Karaoke Nhạc Việt',
      duration: '5:02',
      views: '4.2M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/xypzMU5mMPY/hqdefault.jpg',
    },
    {
      videoId: 'knW7-x7Y7RE',
      title: 'Hãy Trao Cho Anh - Sơn Tùng M-TP (Karaoke Beat)',
      channel: 'V-Pop Karaoke Studio',
      duration: '4:06',
      views: '8.1M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/knW7-x7Y7RE/hqdefault.jpg',
    },
    {
      videoId: 'Llw9Q6akRo4',
      title: 'Lạc Trôi - Sơn Tùng M-TP (Karaoke Tone Nam)',
      channel: 'Karaoke Việt Nam',
      duration: '3:53',
      views: '6.5M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/Llw9Q6akRo4/hqdefault.jpg',
    },
    {
      videoId: '6t-MjBazs3o',
      title: 'Nơi Này Có Anh - Sơn Tùng M-TP (Karaoke HD)',
      channel: 'Karaoke Nhạc Trẻ',
      duration: '4:20',
      views: '9.4M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/6t-MjBazs3o/hqdefault.jpg',
    },
    {
      videoId: 'FN7ALfpGxiI',
      title: 'Nàng Thơ - Hoàng Dũng (Karaoke Beat Gốc)',
      channel: 'Acoustic Karaoke',
      duration: '4:14',
      views: '5.8M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/FN7ALfpGxiI/hqdefault.jpg',
    },
    {
      videoId: 'UqKVL56IJB8',
      title: 'Cắt Đôi Nỗi Sầu - Tăng Duy Tân (Karaoke Remix)',
      channel: 'KTV Pro Beat',
      duration: '3:18',
      views: '7.1M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/UqKVL56IJB8/hqdefault.jpg',
    },
  ],
  bolero: [
    {
      videoId: 'kJQP7kiw5Fk',
      title: 'Sầu Tím Thiệp Hồng - Quang Lê & Lệ Quyên (Karaoke Song Ca)',
      channel: 'Bolero Vàng',
      duration: '4:42',
      views: '12M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/kJQP7kiw5Fk/hqdefault.jpg',
    },
    {
      videoId: 'JGwWNGJdvx8',
      title: 'Duyên Phận - Như Quỳnh (Karaoke Tone Nữ Chuẩn)',
      channel: 'Karaoke Trữ Tình',
      duration: '5:15',
      views: '15M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg',
    },
    {
      videoId: 'YQHsXMglC9A',
      title: 'Vùng Lá Me Bay - Karaoke Bolero Nhạc Sống',
      channel: 'Nhạc Sống KTV',
      duration: '4:50',
      views: '8.3M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/YQHsXMglC9A/hqdefault.jpg',
    },
  ],
  duet: [
    {
      videoId: '2Vv-BfVoq4g',
      title: 'Cơn Mưa Tình Yêu - Hà Anh Tuấn & Phương Linh (Karaoke Song Ca)',
      channel: 'Song Ca Tuyệt Phẩm',
      duration: '4:38',
      views: '6.2M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/2Vv-BfVoq4g/hqdefault.jpg',
    },
    {
      videoId: 'rtOvBOyX00o',
      title: 'Khác Biệt To Lớn - Trịnh Thăng Bình & Liz Kim Cương (Karaoke)',
      channel: 'KTV Song Ca',
      duration: '4:12',
      views: '4.9M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/rtOvBOyX00o/hqdefault.jpg',
    },
  ],
  international: [
    {
      videoId: '450p7goxZqg',
      title: 'John Legend - All of Me (Karaoke Version)',
      channel: 'Sing King Karaoke',
      duration: '4:35',
      views: '24M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/450p7goxZqg/hqdefault.jpg',
    },
    {
      videoId: 'lp-EO5I60KA',
      title: 'Ed Sheeran - Thinking Out Loud (Karaoke Version)',
      channel: 'Sing King Karaoke',
      duration: '4:41',
      views: '18M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/lp-EO5I60KA/hqdefault.jpg',
    },
    {
      videoId: 'RgKAFK5djSk',
      title: 'Wiz Khalifa - See You Again ft. Charlie Puth (Karaoke)',
      channel: 'Karafun Studio',
      duration: '3:57',
      views: '31M lượt xem',
      thumbnail: 'https://i.ytimg.com/vi/RgKAFK5djSk/hqdefault.jpg',
    },
  ],
};

// Simple in-memory search cache (15 min TTL)
const searchCache = new Map<string, { expiresAt: number; items: YouTubeSong[] }>();

function extractYoutubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1]) {
        const id = parts[embedIdx + 1].slice(0, 11);
        return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function formatIsoDuration(iso: string): string {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return '0:00';
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  const secStr = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${secStr}`;
  }
  return `${mins}:${secStr}`;
}

async function searchYouTubeLive(query: string, karaokeOnly: boolean): Promise<YouTubeSong[]> {
  const cleanQuery = query.trim();
  const hasKaraokeWord = /karaoke|beat|instrumental|nhạc sống/i.test(cleanQuery);
  const finalQuery = karaokeOnly && !hasKaraokeWord ? `${cleanQuery} karaoke` : cleanQuery;

  const cacheKey = `${finalQuery.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  // 1. If a direct YouTube URL or videoId was pasted, resolve it via oEmbed
  const directId = extractYoutubeVideoId(cleanQuery);
  if (directId) {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${directId}`)}&format=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        const song: YouTubeSong = {
          videoId: directId,
          title: data.title || `YouTube Video (${directId})`,
          channel: data.author_name || 'YouTube',
          duration: 'YouTube',
          thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
        };
        return [song];
      }
    } catch {
      // fall through
    }
  }

  // 2. If YOUTUBE_API_KEY is configured, use official YouTube Data API v3
  if (process.env.YOUTUBE_API_KEY) {
    try {
      const apiKey = process.env.YOUTUBE_API_KEY;
      const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=18&q=${encodeURIComponent(
        finalQuery
      )}&key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(searchUrl, { signal: AbortSignal.timeout(7000) });
      if (res.ok) {
        const json = (await res.json()) as {
          items?: Array<{
            id?: { videoId?: string };
            snippet?: {
              title?: string;
              channelTitle?: string;
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
            };
          }>;
        };
        const ids = (json.items || []).map((i) => i.id?.videoId).filter(Boolean) as string[];
        let durationsMap = new Map<string, string>();
        if (ids.length > 0) {
          const vRes = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids.join(',')}&key=${encodeURIComponent(apiKey)}`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (vRes.ok) {
            const vJson = (await vRes.json()) as {
              items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
            };
            for (const item of vJson.items || []) {
              if (item.id && item.contentDetails?.duration) {
                durationsMap.set(item.id, formatIsoDuration(item.contentDetails.duration));
              }
            }
          }
        }
        const results: YouTubeSong[] = (json.items || [])
          .filter((i) => i.id?.videoId)
          .map((item) => {
            const vid = item.id!.videoId!;
            return {
              videoId: vid,
              title: item.snippet?.title || 'Karaoke Track',
              channel: item.snippet?.channelTitle || 'YouTube',
              duration: durationsMap.get(vid) || '4:00',
              thumbnail:
                item.snippet?.thumbnails?.high?.url ||
                item.snippet?.thumbnails?.medium?.url ||
                `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            };
          });
        if (results.length > 0) {
          searchCache.set(cacheKey, { expiresAt: Date.now() + 15 * 60 * 1000, items: results });
          return results;
        }
      }
    } catch {
      // Fall back to ytInitialData extraction
    }
  }

  // 3. Real YouTube web search parsing (ytInitialData) — works with zero API key
  try {
    const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(finalQuery)}&hl=vi&gl=VN`;
    const response = await fetch(ytUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (response.ok) {
      const html = await response.text();
      const marker = 'var ytInitialData = ';
      const startIdx = html.indexOf(marker);
      if (startIdx !== -1) {
        const jsonStart = startIdx + marker.length;
        const endMarker = ';</script>';
        const endIdx = html.indexOf(endMarker, jsonStart);
        if (endIdx !== -1) {
          const rawJson = html.slice(jsonStart, endIdx);
          const data = JSON.parse(rawJson);
          const contents =
            data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

          const parsed: YouTubeSong[] = [];
          const seen = new Set<string>();

          for (const section of contents) {
            const items = section?.itemSectionRenderer?.contents || [];
            for (const entry of items) {
              const video = entry?.videoRenderer;
              if (!video || !video.videoId || seen.has(video.videoId)) continue;
              // Skip livestreams without duration if desired, keep normal videos
              const lengthText = video.lengthText?.simpleText;
              if (!lengthText) continue;

              const titleRuns = video.title?.runs || [];
              const title = titleRuns.map((r: { text?: string }) => r.text || '').join('').trim();
              const channel =
                video.ownerText?.runs?.[0]?.text || video.longBylineText?.runs?.[0]?.text || 'YouTube';
              const views = video.shortViewCountText?.simpleText || video.viewCountText?.simpleText || '';
              const thumbs = video.thumbnail?.thumbnails || [];
              const thumbUrl =
                thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`;

              seen.add(video.videoId);
              parsed.push({
                videoId: video.videoId,
                title: title || 'YouTube Karaoke',
                channel,
                duration: lengthText,
                views,
                thumbnail: thumbUrl,
              });

              if (parsed.length >= 20) break;
            }
            if (parsed.length >= 20) break;
          }

          if (parsed.length > 0) {
            searchCache.set(cacheKey, { expiresAt: Date.now() + 15 * 60 * 1000, items: parsed });
            return parsed;
          }
        }
      }
    }
  } catch (err) {
    console.warn('YouTube live search fallback triggered:', err instanceof Error ? err.message : err);
  }

  // 4. Filtered curated fallback if offline/blocked
  const allFallback = [
    ...CURATED_CATALOG.trending,
    ...CURATED_CATALOG.bolero,
    ...CURATED_CATALOG.duet,
    ...CURATED_CATALOG.international,
  ];
  const terms = cleanQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const matched = allFallback.filter((s) =>
    terms.some((t) => s.title.toLowerCase().includes(t) || s.channel.toLowerCase().includes(t))
  );
  return matched.length > 0 ? matched : allFallback.slice(0, 8);
}

// ---------------------------------------------------------------------------
// Authoritative Room & WebSocket Manager
// ---------------------------------------------------------------------------
interface ClientMeta {
  ws: WebSocket;
  id: string;
  roomCode: string;
  role: ClientRole;
  name: string;
}

const rooms = new Map<string, RoomState>();
const roomClients = new Map<string, Set<ClientMeta>>();

function generateRoomCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function getOrCreateRoom(rawCode?: string): RoomState {
  const code = (rawCode || generateRoomCode()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'KTV8';
  let room = rooms.get(code);
  if (!room) {
    room = {
      roomCode: code,
      currentSong: null,
      queue: [],
      playbackState: 'idle',
      currentTime: 0,
      duration: 0,
      volume: 85,
      isMuted: false,
      tvConnected: false,
      remotes: [],
      seekRequest: null,
      replaySeq: 0,
    };
    rooms.set(code, room);
  }
  return room;
}

function syncPresence(roomCode: string) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const clients = roomClients.get(roomCode);
  if (!clients) {
    room.tvConnected = false;
    room.remotes = [];
    return;
  }
  let hasTv = false;
  const remotes: { id: string; name: string; joinedAt: number }[] = [];
  for (const c of clients) {
    if (c.role === 'tv') hasTv = true;
    if (c.role === 'remote') {
      remotes.push({ id: c.id, name: c.name, joinedAt: Date.now() });
    }
  }
  room.tvConnected = hasTv;
  room.remotes = remotes;
}

function broadcastRoomState(roomCode: string) {
  const room = rooms.get(roomCode);
  const clients = roomClients.get(roomCode);
  if (!room || !clients) return;
  const payload: ServerMessage = { type: 'room:state', state: room };
  const serialized = JSON.stringify(payload);
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(serialized);
    }
  }
}

function broadcastToRole(roomCode: string, targetRole: ClientRole | 'all', msg: ServerMessage) {
  const clients = roomClients.get(roomCode);
  if (!clients) return;
  const serialized = JSON.stringify(msg);
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN && (targetRole === 'all' || c.role === targetRole)) {
      c.ws.send(serialized);
    }
  }
}

function advanceQueue(room: RoomState) {
  if (room.queue.length > 0) {
    const nextSong = room.queue.shift()!;
    room.currentSong = nextSong;
    room.playbackState = 'playing';
    room.currentTime = 0;
    room.duration = 0;
    room.seekRequest = null;
  } else {
    room.currentSong = null;
    room.playbackState = 'idle';
    room.currentTime = 0;
    room.duration = 0;
    room.seekRequest = null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  // Live YouTube Search API
  app.get('/api/youtube/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const karaokeOnly = req.query.karaokeOnly !== 'false';
    if (!q) {
      return res.json({ items: CURATED_CATALOG.trending, query: '' });
    }
    try {
      const items = await searchYouTubeLive(q, karaokeOnly);
      return res.json({ items, query: q });
    } catch (err) {
      console.error('Search error:', err);
      return res.status(500).json({ error: 'Không thể tìm kiếm bài hát trên YouTube lúc này.' });
    }
  });

  // Category Catalog API (fetches real live YouTube karaoke results per Vietnamese genre)
  app.get('/api/youtube/catalog', async (req, res) => {
    const category = String(req.query.category || 'trending');
    const queryMap: Record<string, string> = {
      trending: 'karaoke nhạc trẻ việt nam hot nhất hiện nay beat chuẩn',
      bolero: 'karaoke nhạc bolero trữ tình hay nhất',
      duet: 'karaoke song ca nam nữ hay nhất',
      remix: 'karaoke nhạc remix sôi động beat chuẩn',
      international: 'karaoke english hit songs sing king',
    };
    const searchQuery = queryMap[category] || queryMap.trending;
    try {
      const items = await searchYouTubeLive(searchQuery, false);
      return res.json({ category, items });
    } catch {
      const fallback = CURATED_CATALOG[category] || CURATED_CATALOG.trending;
      return res.json({ category, items: fallback });
    }
  });

  // Room state REST helper
  app.get('/api/rooms/:code', (req, res) => {
    const room = getOrCreateRoom(req.params.code);
    res.json({ state: room });
  });

  // Create HTTP server so Express & WebSocket share port 3000
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let clientMeta: ClientMeta | null = null;

    ws.on('message', (rawData) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'room:join') {
        const room = getOrCreateRoom(msg.roomCode);
        if (clientMeta) {
          const prevSet = roomClients.get(clientMeta.roomCode);
          prevSet?.delete(clientMeta);
          syncPresence(clientMeta.roomCode);
          broadcastRoomState(clientMeta.roomCode);
        }

        const id = `c_${Math.random().toString(36).slice(2, 9)}`;
        clientMeta = {
          ws,
          id,
          roomCode: room.roomCode,
          role: msg.role,
          name:
            (msg.deviceName || '').trim() ||
            (msg.role === 'tv' ? 'Android TV' : `Điện thoại ${room.remotes.length + 1}`),
        };
        if (!roomClients.has(room.roomCode)) {
          roomClients.set(room.roomCode, new Set());
        }
        roomClients.get(room.roomCode)!.add(clientMeta);
        syncPresence(room.roomCode);
        broadcastRoomState(room.roomCode);
        return;
      }

      if (!clientMeta) return;
      const room = rooms.get(clientMeta.roomCode);
      if (!room) return;

      switch (msg.type) {
        case 'queue:add': {
          const newItem: QueueItem = {
            ...msg.song,
            id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            requestedBy: (msg.requestedBy || clientMeta.name || 'Khách').trim(),
            addedAt: Date.now(),
          };
          if (!room.currentSong && room.playbackState === 'idle') {
            room.currentSong = newItem;
            room.playbackState = 'playing';
            room.currentTime = 0;
            room.duration = 0;
            room.seekRequest = null;
          } else if (msg.priority) {
            room.queue.unshift(newItem);
          } else {
            room.queue.push(newItem);
          }
          broadcastRoomState(room.roomCode);
          break;
        }

        case 'queue:play_now': {
          const newItem: QueueItem = {
            ...msg.song,
            id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            requestedBy: (msg.requestedBy || clientMeta.name || 'Khách').trim(),
            addedAt: Date.now(),
          };
          room.currentSong = newItem;
          room.playbackState = 'playing';
          room.currentTime = 0;
          room.duration = 0;
          room.seekRequest = null;
          broadcastRoomState(room.roomCode);
          break;
        }

        case 'queue:remove': {
          room.queue = room.queue.filter((item) => item.id !== msg.itemId);
          broadcastRoomState(room.roomCode);
          break;
        }

        case 'queue:promote': {
          const idx = room.queue.findIndex((item) => item.id === msg.itemId);
          if (idx > 0) {
            const [item] = room.queue.splice(idx, 1);
            room.queue.unshift(item);
            broadcastRoomState(room.roomCode);
          }
          break;
        }

        case 'queue:clear': {
          room.queue = [];
          broadcastRoomState(room.roomCode);
          break;
        }

        case 'player:command': {
          const { command, value } = msg;
          if (command === 'play') {
            if (room.currentSong) room.playbackState = 'playing';
          } else if (command === 'pause') {
            if (room.currentSong && room.playbackState === 'playing') room.playbackState = 'paused';
          } else if (command === 'toggle') {
            if (room.currentSong) {
              room.playbackState = room.playbackState === 'playing' ? 'paused' : 'playing';
            }
          } else if (command === 'next') {
            advanceQueue(room);
          } else if (command === 'replay') {
            if (room.currentSong) {
              room.playbackState = 'playing';
              room.currentTime = 0;
              room.replaySeq += 1;
            }
          } else if (command === 'seek' && typeof value === 'number' && Number.isFinite(value)) {
            const maxDur = room.duration > 0 ? room.duration : value;
            const clamped = Math.max(0, Math.min(maxDur, value));
            room.currentTime = clamped;
            room.seekRequest = { seq: (room.seekRequest?.seq || 0) + 1, time: clamped };
          } else if (command === 'volume' && typeof value === 'number') {
            room.volume = Math.max(0, Math.min(100, Math.round(value)));
            if (room.volume > 0 && room.isMuted) room.isMuted = false;
          } else if (command === 'mute') {
            room.isMuted = typeof value === 'boolean' ? value : !room.isMuted;
          }
          broadcastRoomState(room.roomCode);
          break;
        }

        case 'player:progress': {
          room.currentTime = msg.currentTime;
          room.duration = msg.duration;
          if (msg.playbackState) {
            room.playbackState = msg.playbackState;
          }
          broadcastRoomState(room.roomCode);
          break;
        }

        case 'player:ended': {
          advanceQueue(room);
          broadcastRoomState(room.roomCode);
          break;
        }

        case 'stage:cheer': {
          const cheer: CheerEvent = {
            id: `ch_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            kind: msg.kind,
            sender: msg.sender || clientMeta.name,
            timestamp: Date.now(),
          };
          broadcastToRole(room.roomCode, 'tv', { type: 'stage:cheer', cheer });
          break;
        }
      }
    });

    ws.on('close', () => {
      if (!clientMeta) return;
      const set = roomClients.get(clientMeta.roomCode);
      set?.delete(clientMeta);
      syncPresence(clientMeta.roomCode);
      broadcastRoomState(clientMeta.roomCode);
    });
  });

  // Mount Vite middleware in dev, or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`HT Karaoke server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
