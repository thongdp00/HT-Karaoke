import test from 'node:test';
import assert from 'node:assert/strict';
import type { QueueItem, RoomState } from '../types/karaoke.ts';
import {
  YT_PLAYER_STATE,
  applyPlayerCommandTransition,
  applyProgressUpdate,
  applyQueueAddTransition,
  applySongEndedTransition,
  isYouTubeEndedState,
  shouldShowPlayerOverlay,
  shouldTriggerPreEndTransition,
} from './playerState.ts';

function makeSong(id: string, videoId = 'vid12345678'): QueueItem {
  return {
    id,
    videoId,
    title: `Song ${id}`,
    channel: 'Karaoke Channel',
    duration: '4:00',
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    requestedBy: 'Tester',
    addedAt: 1000,
  };
}

function makeRoom(overrides: Partial<RoomState> = {}): RoomState {
  return {
    roomCode: 'KTV8',
    currentSong: null,
    queue: [],
    playbackState: 'idle',
    currentTime: 0,
    duration: 0,
    volume: 85,
    isMuted: false,
    tvConnected: true,
    remotes: [],
    seekRequest: null,
    replaySeq: 0,
    ...overrides,
  };
}

test('isYouTubeEndedState detects YT.PlayerState.ENDED and numeric 0', () => {
  assert.equal(isYouTubeEndedState(0), true);
  assert.equal(isYouTubeEndedState(YT_PLAYER_STATE.ENDED, 0), true);
  assert.equal(isYouTubeEndedState(YT_PLAYER_STATE.PLAYING, 0), false);
  assert.equal(isYouTubeEndedState(YT_PLAYER_STATE.PAUSED, 0), false);
});

test('shouldTriggerPreEndTransition triggers only near end while playing', () => {
  assert.equal(
    shouldTriggerPreEndTransition({
      playerState: YT_PLAYER_STATE.PLAYING,
      currentTime: 199,
      duration: 200,
      alreadyTriggered: false,
    }),
    true
  );
  assert.equal(
    shouldTriggerPreEndTransition({
      playerState: YT_PLAYER_STATE.PLAYING,
      currentTime: 100,
      duration: 200,
      alreadyTriggered: false,
    }),
    false
  );
  assert.equal(
    shouldTriggerPreEndTransition({
      playerState: YT_PLAYER_STATE.PAUSED,
      currentTime: 199,
      duration: 200,
      alreadyTriggered: false,
    }),
    false
  );
  assert.equal(
    shouldTriggerPreEndTransition({
      playerState: YT_PLAYER_STATE.PLAYING,
      currentTime: 199,
      duration: 200,
      alreadyTriggered: true,
    }),
    false
  );
});

test('shouldShowPlayerOverlay is hidden while actively singing and visible when ended or switching', () => {
  assert.equal(shouldShowPlayerOverlay({ playbackState: 'playing', isEndingCover: false }), false);
  assert.equal(shouldShowPlayerOverlay({ playbackState: 'paused', isEndingCover: false }), false);
  assert.equal(shouldShowPlayerOverlay({ playbackState: 'playing', isEndingCover: true }), true);
  assert.equal(shouldShowPlayerOverlay({ playbackState: 'ended', isEndingCover: false }), true);
  assert.equal(shouldShowPlayerOverlay({ playbackState: 'idle', isEndingCover: false }), true);
});

test('applySongEndedTransition advances immediately when queue has next song', () => {
  const s1 = makeSong('s1', 'aaaaaaaaaaa');
  const s2 = makeSong('s2', 'bbbbbbbbbbb');
  const room = makeRoom({
    currentSong: s1,
    queue: [s2],
    playbackState: 'playing',
    currentTime: 240,
    duration: 240,
  });

  const next = applySongEndedTransition(room);
  assert.equal(next.currentSong?.id, 's2');
  assert.equal(next.queue.length, 0);
  assert.equal(next.playbackState, 'playing');
  assert.equal(next.currentTime, 0);
});

test('applySongEndedTransition enters ended state with currentSong retained when queue is empty', () => {
  const s1 = makeSong('s1', 'aaaaaaaaaaa');
  const room = makeRoom({
    currentSong: s1,
    queue: [],
    playbackState: 'playing',
    currentTime: 239,
    duration: 240,
  });

  const next = applySongEndedTransition(room);
  assert.equal(next.currentSong?.id, 's1');
  assert.equal(next.playbackState, 'ended');
  assert.equal(next.queue.length, 0);
});

test('applyQueueAddTransition starts playing immediately if room was ended', () => {
  const s1 = makeSong('s1', 'aaaaaaaaaaa');
  const s2 = makeSong('s2', 'bbbbbbbbbbb');
  const room = makeRoom({
    currentSong: s1,
    queue: [],
    playbackState: 'ended',
  });

  const next = applyQueueAddTransition(room, s2);
  assert.equal(next.currentSong?.id, 's2');
  assert.equal(next.playbackState, 'playing');
  assert.equal(next.queue.length, 0);
});

test('replay and play from ended state reset time and increment replaySeq', () => {
  const s1 = makeSong('s1', 'aaaaaaaaaaa');
  const endedRoom = makeRoom({
    currentSong: s1,
    playbackState: 'ended',
    currentTime: 240,
    duration: 240,
    replaySeq: 1,
  });

  const replayed = applyPlayerCommandTransition(endedRoom, 'replay');
  assert.equal(replayed.playbackState, 'playing');
  assert.equal(replayed.currentTime, 0);
  assert.equal(replayed.replaySeq, 2);

  const toggled = applyPlayerCommandTransition(endedRoom, 'toggle');
  assert.equal(toggled.playbackState, 'playing');
  assert.equal(toggled.replaySeq, 2);
});

test('applyProgressUpdate does not clobber ended or idle playbackState', () => {
  const s1 = makeSong('s1');
  const endedRoom = makeRoom({
    currentSong: s1,
    playbackState: 'ended',
    currentTime: 240,
    duration: 240,
  });

  const updated = applyProgressUpdate(endedRoom, 239, 240, 'playing');
  assert.equal(updated.playbackState, 'ended');
});
