import type { ClientMessage, PlaybackStatus, YouTubeSong } from '../types/karaoke';

export interface DeviceHardwareHints {
  userAgent?: string;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  prefersReducedMotion?: boolean;
}

/**
 * Detects Android TV / Smart TV Boxes or low-RAM/low-core devices where heavy
 * CSS backdrop-blur, excessive particle animations, and shadow filters over video cause frame drops.
 */
export function isLowEndDeviceProfile(hints?: DeviceHardwareHints): boolean {
  const ua =
    hints?.userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const cores =
    hints?.hardwareConcurrency ??
    (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined);
  const mem =
    hints?.deviceMemory ??
    (typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined);
  const reducedMotion =
    hints?.prefersReducedMotion ??
    (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false);

  if (reducedMotion) return true;
  if (typeof mem === 'number' && mem > 0 && mem <= 2) return true;
  if (typeof cores === 'number' && cores > 0 && cores <= 4) {
    return true;
  }
  if (/Tizen|Web0S|WebOS|SmartTV|SMART-TV|Android TV|BRAVIA|AFTB|AFTS|AFTM|AFT|GoogleTV|CrKey|Amlogic|Rockchip|Allwinner|MStar/i.test(ua)) {
    return true;
  }
  return false;
}

/**
 * Exponential backoff with +/-20% jitter for WebSocket reconnects on flaky Wi-Fi.
 */
export function computeReconnectDelayMs(
  attempt: number,
  randomFn: () => number = Math.random
): number {
  const safeAttempt = Math.max(0, Math.min(8, Math.floor(attempt)));
  const base = Math.min(4500, 600 * Math.pow(1.8, safeAttempt));
  const jitterFactor = 0.8 + Math.max(0, Math.min(1, randomFn())) * 0.4;
  return Math.round(base * jitterFactor);
}

/**
 * Coalesces high-frequency / superseded commands in the offline buffer and caps size
 * so reconnecting on weak Wi-Fi never floods the socket with stale events.
 */
export function enqueuePendingMessage(
  queue: ClientMessage[],
  msg: ClientMessage,
  maxLen = 20
): ClientMessage[] {
  const next = queue.slice();

  if (msg.type === 'ping') {
    return next;
  }

  if (msg.type === 'player:progress') {
    const idx = next.findIndex((item) => item.type === 'player:progress');
    if (idx >= 0) next.splice(idx, 1);
  } else if (msg.type === 'player:command' && (msg.command === 'volume' || msg.command === 'seek')) {
    const idx = next.findIndex(
      (item) => item.type === 'player:command' && item.command === msg.command
    );
    if (idx >= 0) next.splice(idx, 1);
  } else if (msg.type === 'room:join') {
    const idx = next.findIndex((item) => item.type === 'room:join');
    if (idx >= 0) next.splice(idx, 1);
  }

  next.push(msg);
  if (next.length > maxLen) {
    return next.slice(next.length - maxLen);
  }
  return next;
}

export interface ProgressSnapshot {
  currentTime: number;
  duration: number;
  playbackState?: PlaybackStatus;
}

/**
 * Prevents redundant progress broadcasts over WebSocket when playback state/duration
 * are unchanged and elapsed time moved less than 0.75s.
 */
export function shouldBroadcastProgress(
  prev: ProgressSnapshot,
  next: ProgressSnapshot
): boolean {
  if (next.playbackState && next.playbackState !== prev.playbackState) {
    return true;
  }
  if (Math.abs((next.duration || 0) - (prev.duration || 0)) >= 0.5) {
    return true;
  }
  return Math.abs((next.currentTime || 0) - (prev.currentTime || 0)) >= 0.75;
}

interface CacheEntry {
  items: YouTubeSong[];
  storedAt: number;
}

/**
 * Client-side stale-while-revalidate catalog & search cache with optional localStorage persistence
 * so category switching is instantaneous and survives brief Wi-Fi drops.
 */
export class SongListCache {
  private memory = new Map<string, CacheEntry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly storageKeyPrefix: string;

  constructor(options?: { ttlMs?: number; maxEntries?: number; storageKeyPrefix?: string }) {
    this.ttlMs = options?.ttlMs ?? 15 * 60 * 1000;
    this.maxEntries = options?.maxEntries ?? 30;
    this.storageKeyPrefix = options?.storageKeyPrefix ?? 'htkaraoke_cache_';
  }

  get(key: string, now = Date.now()): { items: YouTubeSong[]; isFresh: boolean } | null {
    let entry = this.memory.get(key);
    if (!entry) {
      entry = this.readStorage(key) ?? undefined;
      if (entry) {
        this.memory.set(key, entry);
      }
    }
    if (!entry) return null;
    // Move to end for LRU
    this.memory.delete(key);
    this.memory.set(key, entry);
    return {
      items: entry.items,
      isFresh: now - entry.storedAt <= this.ttlMs,
    };
  }

  set(key: string, items: YouTubeSong[], now = Date.now()): void {
    const entry: CacheEntry = { items, storedAt: now };
    this.memory.delete(key);
    this.memory.set(key, entry);
    while (this.memory.size > this.maxEntries) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey !== undefined) {
        this.memory.delete(oldestKey);
      } else {
        break;
      }
    }
    this.writeStorage(key, entry);
  }

  private readStorage(key: string): CacheEntry | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(`${this.storageKeyPrefix}${key}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CacheEntry>;
      if (!Array.isArray(parsed.items) || typeof parsed.storedAt !== 'number') return null;
      return { items: parsed.items, storedAt: parsed.storedAt };
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, entry: CacheEntry): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(
        `${this.storageKeyPrefix}${key}`,
        JSON.stringify({ items: entry.items.slice(0, 20), storedAt: entry.storedAt })
      );
    } catch {
      // Ignore quota errors on low-storage devices
    }
  }
}

export async function fetchJsonWithRetry<T>(
  url: string,
  options?: { retries?: number; timeoutMs?: number; signal?: AbortSignal; cache?: RequestCache }
): Promise<T> {
  const retries = options?.retries ?? 2;
  const timeoutMs = options?.timeoutMs ?? 5500;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (options?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const controller = new AbortController();
    const onOuterAbort = () => controller.abort();
    options?.signal?.addEventListener('abort', onOuterAbort, { once: true });
    const timeoutId =
      typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), timeoutMs)
        : setTimeout(() => controller.abort(), timeoutMs);

    try {
      const fetchInit: RequestInit = options?.cache
        ? { signal: controller.signal, cache: options.cache }
        : { signal: controller.signal };
      const res = await fetch(url, fetchInit);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (options?.signal?.aborted) {
        throw err;
      }
      if (attempt < retries) {
        const waitMs = 250 * (attempt + 1);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    } finally {
      clearTimeout(timeoutId as number);
      options?.signal?.removeEventListener('abort', onOuterAbort);
    }
  }

  throw lastError;
}
