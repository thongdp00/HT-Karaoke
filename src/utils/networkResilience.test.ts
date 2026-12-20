import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeReconnectDelayMs,
  enqueuePendingMessage,
  isLowEndDeviceProfile,
  shouldBroadcastProgress,
  SongListCache,
} from './networkResilience.ts';
import type { ClientMessage, YouTubeSong } from '../types/karaoke.ts';

const SAMPLE_SONG: YouTubeSong = {
  videoId: 'abc12345678',
  title: 'Test Song',
  channel: 'Test Channel',
  duration: '4:00',
  thumbnail: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
};

test('isLowEndDeviceProfile detects Android TV / Smart TV boxes and low-RAM/low-core devices', () => {
  assert.equal(
    isLowEndDeviceProfile({
      userAgent: 'Mozilla/5.0 (Linux; Android 11; Amlogic TV Box) AppleWebKit/537.36',
      hardwareConcurrency: 4,
      deviceMemory: 2,
    }),
    true
  );
  assert.equal(
    isLowEndDeviceProfile({
      userAgent: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5)',
      hardwareConcurrency: 8,
      deviceMemory: 8,
    }),
    true
  );
  assert.equal(
    isLowEndDeviceProfile({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0',
      hardwareConcurrency: 8,
      deviceMemory: 8,
      prefersReducedMotion: false,
    }),
    false
  );
});

test('computeReconnectDelayMs scales exponentially with jitter and respects upper bound', () => {
  const d0 = computeReconnectDelayMs(0, () => 0.5);
  const d1 = computeReconnectDelayMs(1, () => 0.5);
  const d5 = computeReconnectDelayMs(5, () => 0.5);
  assert.equal(d0, 600);
  assert.ok(d1 > d0);
  assert.ok(d5 <= 5400);
});

test('enqueuePendingMessage coalesces duplicate volume/seek/progress events and caps buffer size', () => {
  let queue: ClientMessage[] = [];
  queue = enqueuePendingMessage(queue, { type: 'player:command', command: 'volume', value: 40 });
  queue = enqueuePendingMessage(queue, { type: 'player:command', command: 'volume', value: 70 });
  queue = enqueuePendingMessage(queue, { type: 'player:progress', currentTime: 5, duration: 100 });
  queue = enqueuePendingMessage(queue, { type: 'player:progress', currentTime: 10, duration: 100 });
  queue = enqueuePendingMessage(queue, { type: 'queue:add', song: SAMPLE_SONG });
  queue = enqueuePendingMessage(queue, { type: 'ping' });

  assert.equal(queue.length, 3);
  assert.deepEqual(queue[0], { type: 'player:command', command: 'volume', value: 70 });
  assert.deepEqual(queue[1], { type: 'player:progress', currentTime: 10, duration: 100 });
  assert.equal(queue[2].type, 'queue:add');
});

test('shouldBroadcastProgress filters tiny time deltas while passing state or duration changes', () => {
  assert.equal(
    shouldBroadcastProgress(
      { currentTime: 10, duration: 200, playbackState: 'playing' },
      { currentTime: 10.3, duration: 200, playbackState: 'playing' }
    ),
    false
  );
  assert.equal(
    shouldBroadcastProgress(
      { currentTime: 10, duration: 200, playbackState: 'playing' },
      { currentTime: 11.0, duration: 200, playbackState: 'playing' }
    ),
    true
  );
  assert.equal(
    shouldBroadcastProgress(
      { currentTime: 10, duration: 200, playbackState: 'playing' },
      { currentTime: 10.1, duration: 200, playbackState: 'paused' }
    ),
    true
  );
});

test('SongListCache tracks freshness and evicts oldest entries at capacity', () => {
  const cache = new SongListCache({ ttlMs: 1000, maxEntries: 2 });
  cache.set('cat:a', [SAMPLE_SONG], 100);
  cache.set('cat:b', [SAMPLE_SONG], 200);

  const hitFresh = cache.get('cat:a', 500);
  assert.ok(hitFresh);
  assert.equal(hitFresh.isFresh, true);

  cache.set('cat:c', [SAMPLE_SONG], 600);
  // cat:b was least-recently-used because cat:a was accessed at 500
  assert.equal(cache.get('cat:b', 700), null);
  const staleHit = cache.get('cat:a', 2000);
  assert.ok(staleHit);
  assert.equal(staleHit.isFresh, false);
});

test('fetchJsonWithRetry forwards cache option such as no-store for live room checks', async () => {
  const { fetchJsonWithRetry } = await import('./networkResilience.ts');
  const origFetch = globalThis.fetch;
  let capturedCache: RequestCache | undefined;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedCache = init?.cache;
    return new Response(JSON.stringify({ tvConnected: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const res = await fetchJsonWithRetry<{ tvConnected: boolean }>(
      'http://localhost:3000/api/rooms/ABCD/status',
      { retries: 0, timeoutMs: 2000, cache: 'no-store' }
    );
    assert.equal(res.tvConnected, true);
    assert.equal(capturedCache, 'no-store');
  } finally {
    globalThis.fetch = origFetch;
  }
});
