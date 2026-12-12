import type { PlaybackStatus, QueueItem, RoomState } from '../types/karaoke.ts';

export const YT_PLAYER_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

export function isYouTubeEndedState(
  stateData: number,
  ytEndedConstant: number = YT_PLAYER_STATE.ENDED
): boolean {
  return stateData === YT_PLAYER_STATE.ENDED || stateData === ytEndedConstant;
}

export function shouldTriggerPreEndTransition(params: {
  playerState: number;
  currentTime: number;
  duration: number;
  alreadyTriggered: boolean;
}): boolean {
  const { playerState, currentTime, duration, alreadyTriggered } = params;
  if (alreadyTriggered) return false;
  if (playerState !== YT_PLAYER_STATE.PLAYING) return false;
  if (!Number.isFinite(duration) || !Number.isFinite(currentTime)) return false;
  return duration > 8 && currentTime >= duration - 1.2;
}

export function shouldShowPlayerOverlay(params: {
  playbackState: PlaybackStatus;
  isEndingCover: boolean;
}): boolean {
  return (
    params.isEndingCover ||
    params.playbackState === 'ended' ||
    params.playbackState === 'idle'
  );
}

export function applySongEndedTransition(room: RoomState): RoomState {
  if (room.queue.length > 0) {
    const [nextSong, ...restQueue] = room.queue;
    return {
      ...room,
      currentSong: nextSong,
      queue: restQueue,
      playbackState: 'playing',
      currentTime: 0,
      duration: 0,
      seekRequest: null,
    };
  }

  return {
    ...room,
    playbackState: room.currentSong ? 'ended' : 'idle',
    currentTime: room.currentSong ? room.duration || room.currentTime : 0,
    seekRequest: null,
  };
}

export function applyQueueAddTransition(
  room: RoomState,
  newItem: QueueItem,
  priority?: boolean
): RoomState {
  if (!room.currentSong || room.playbackState === 'idle' || room.playbackState === 'ended') {
    return {
      ...room,
      currentSong: newItem,
      playbackState: 'playing',
      currentTime: 0,
      duration: 0,
      seekRequest: null,
    };
  }

  return {
    ...room,
    queue: priority ? [newItem, ...room.queue] : [...room.queue, newItem],
  };
}

export function applyPlayerCommandTransition(
  room: RoomState,
  command: 'play' | 'pause' | 'toggle' | 'next' | 'replay' | 'seek' | 'volume' | 'mute',
  value?: number | boolean
): RoomState {
  if (command === 'play') {
    if (!room.currentSong) return room;
    if (room.playbackState === 'ended') {
      return {
        ...room,
        playbackState: 'playing',
        currentTime: 0,
        replaySeq: room.replaySeq + 1,
      };
    }
    return { ...room, playbackState: 'playing' };
  }

  if (command === 'pause') {
    if (room.currentSong && room.playbackState === 'playing') {
      return { ...room, playbackState: 'paused' };
    }
    return room;
  }

  if (command === 'toggle') {
    if (!room.currentSong) return room;
    if (room.playbackState === 'ended') {
      return {
        ...room,
        playbackState: 'playing',
        currentTime: 0,
        replaySeq: room.replaySeq + 1,
      };
    }
    return {
      ...room,
      playbackState: room.playbackState === 'playing' ? 'paused' : 'playing',
    };
  }

  if (command === 'next') {
    if (room.queue.length > 0) {
      const [nextSong, ...restQueue] = room.queue;
      return {
        ...room,
        currentSong: nextSong,
        queue: restQueue,
        playbackState: 'playing',
        currentTime: 0,
        duration: 0,
        seekRequest: null,
      };
    }
    return {
      ...room,
      currentSong: null,
      playbackState: 'idle',
      currentTime: 0,
      duration: 0,
      seekRequest: null,
    };
  }

  if (command === 'replay') {
    if (!room.currentSong) return room;
    return {
      ...room,
      playbackState: 'playing',
      currentTime: 0,
      replaySeq: room.replaySeq + 1,
    };
  }

  if (command === 'seek' && typeof value === 'number' && Number.isFinite(value)) {
    const maxDur = room.duration > 0 ? room.duration : value;
    const clamped = Math.max(0, Math.min(maxDur, value));
    return {
      ...room,
      currentTime: clamped,
      seekRequest: { seq: (room.seekRequest?.seq || 0) + 1, time: clamped },
    };
  }

  if (command === 'volume' && typeof value === 'number' && Number.isFinite(value)) {
    const nextVol = Math.max(0, Math.min(100, Math.round(value)));
    return {
      ...room,
      volume: nextVol,
      isMuted: nextVol > 0 && room.isMuted ? false : room.isMuted,
    };
  }

  if (command === 'mute') {
    return {
      ...room,
      isMuted: typeof value === 'boolean' ? value : !room.isMuted,
    };
  }

  return room;
}

export function applyProgressUpdate(
  room: RoomState,
  currentTime: number,
  duration: number,
  playbackState?: PlaybackStatus
): RoomState {
  if (room.playbackState === 'ended' || room.playbackState === 'idle') {
    return room;
  }
  return {
    ...room,
    currentTime,
    duration,
    playbackState: playbackState ?? room.playbackState,
  };
}
