export interface YouTubeSong {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views?: string;
  thumbnail: string;
}

export interface QueueItem extends YouTubeSong {
  id: string;
  requestedBy: string;
  addedAt: number;
}

export interface ConnectedRemote {
  id: string;
  deviceId: string;
  name: string;
  deviceType: string;
  joinedAt: number;
}

export interface CheerEvent {
  id: string;
  kind:
    | 'applause'
    | 'cheer'
    | 'laugh'
    | 'awesome'
    | 'fire'
    | 'dj_horn'
    | 'heart'
    | 'encore'
    | 'whistle'
    | 'drumroll'
    | 'kiss';
  sender: string;
  timestamp: number;
}

export type BannerTheme = 'birthday' | 'new_year' | 'celebration' | 'love' | 'custom';

export interface BannerEvent {
  id: string;
  theme: BannerTheme;
  text: string;
  sender: string;
  timestamp: number;
}

export type PlaybackStatus = 'idle' | 'playing' | 'paused';

export interface SponsorBlockSegment {
  UUID: string;
  category: string;
  segment: [number, number];
  actionType?: string;
}

export interface RoomState {
  roomCode: string;
  currentSong: QueueItem | null;
  queue: QueueItem[];
  playbackState: PlaybackStatus;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  tvConnected: boolean;
  remotes: ConnectedRemote[];
  seekRequest: { seq: number; time: number } | null;
  replaySeq: number;
  sponsorSegments: SponsorBlockSegment[];
  sponsorBlockEnabled: boolean;
}

export type ClientRole = 'tv' | 'remote';

export type ClientMessage =
  | {
      type: 'room:join';
      roomCode: string;
      role: ClientRole;
      deviceName?: string;
      deviceId?: string;
      deviceType?: string;
    }
  | { type: 'queue:add'; song: YouTubeSong; requestedBy?: string; priority?: boolean }
  | { type: 'queue:play_now'; song: YouTubeSong; requestedBy?: string }
  | { type: 'queue:remove'; itemId: string }
  | { type: 'queue:promote'; itemId: string }
  | { type: 'queue:clear' }
  | {
      type: 'player:command';
      command: 'play' | 'pause' | 'toggle' | 'next' | 'replay' | 'seek' | 'volume' | 'mute' | 'sponsorblock';
      value?: number | boolean;
    }
  | { type: 'player:progress'; currentTime: number; duration: number; playbackState?: PlaybackStatus }
  | { type: 'player:ended' }
  | { type: 'stage:cheer'; kind: CheerEvent['kind']; sender?: string }
  | { type: 'stage:banner'; theme: BannerTheme; text: string; sender?: string }
  | { type: 'ping'; ts?: number };

export type ServerMessage =
  | { type: 'room:state'; state: RoomState }
  | { type: 'player:tick'; roomCode: string; currentTime: number; duration: number; playbackState?: PlaybackStatus }
  | { type: 'stage:cheer'; cheer: CheerEvent }
  | { type: 'stage:banner'; banner: BannerEvent }
  | { type: 'pong'; ts?: number }
  | { type: 'error'; message: string };
