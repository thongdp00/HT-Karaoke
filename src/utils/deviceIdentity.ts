import type { ConnectedRemote } from '../types/karaoke';

export const DEVICE_ID_STORAGE_KEY = 'htkaraoke_device_id';
export const TV_ROOM_CODE_STORAGE_KEY = 'htkaraoke_tv_room_code';
export const REMOTE_LAST_ROOM_STORAGE_KEY = 'htkaraoke_remote_last_room';
export const SINGER_NAME_STORAGE_KEY = 'htkaraoke_singer_name';

export interface RemoteLastRoom {
  roomCode: string;
  deviceId: string;
  singerName: string;
  updatedAt: number;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function getSafeLocalStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

export function generateDeviceUuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += '-';
    } else if (i === 14) {
      out += '4';
    } else if (i === 19) {
      out += hex[(Math.floor(Math.random() * 16) & 0x3) | 0x8];
    } else {
      out += hex[Math.floor(Math.random() * 16)];
    }
  }
  return out;
}

export function getOrCreateDeviceId(storage?: StorageLike | null): string {
  const store = storage === undefined ? getSafeLocalStorage() : storage;
  if (store) {
    try {
      const existing = (store.getItem(DEVICE_ID_STORAGE_KEY) || '').trim();
      if (existing.length >= 8) {
        return existing;
      }
    } catch {
      // ignore
    }
  }

  const created = generateDeviceUuid();
  if (store) {
    try {
      store.setItem(DEVICE_ID_STORAGE_KEY, created);
    } catch {
      // ignore
    }
  }
  return created;
}

export function detectDeviceType(
  rawUserAgent?: string,
  rawPlatform?: string,
  maxTouchPoints = 0
): string {
  const ua =
    rawUserAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const platform =
    rawPlatform ??
    (typeof navigator !== 'undefined' ? navigator.platform || '' : '');
  const touchPoints =
    typeof navigator !== 'undefined' && rawUserAgent === undefined
      ? navigator.maxTouchPoints || 0
      : maxTouchPoints;

  let device = 'PC';
  if (
    /Tizen|Web0S|WebOS|SmartTV|SMART-TV|Android TV|BRAVIA|AFTB|AFTS|AFTM|AFT|GoogleTV|CrKey|HbbTV|NetCast/i.test(
      ua
    )
  ) {
    device = 'Smart TV';
  } else if (/iPhone/i.test(ua)) {
    device = 'iPhone';
  } else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua + platform) && touchPoints > 1)) {
    device = 'iPad';
  } else if (/Android/i.test(ua)) {
    device = 'Android';
  } else if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) {
    device = 'PC';
  }

  let browser = '';
  if (/Tizen/i.test(ua)) {
    browser = 'Tizen';
  } else if (/Web0S|WebOS/i.test(ua)) {
    browser = 'webOS';
  } else if (/coc_coc_browser/i.test(ua)) {
    browser = 'Cốc Cốc';
  } else if (/SamsungBrowser/i.test(ua)) {
    browser = 'Samsung Browser';
  } else if (/Edg\/|EdgA\/|EdgiOS\//i.test(ua)) {
    browser = 'Edge';
  } else if (/OPR\/|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/Firefox|FxiOS/i.test(ua)) {
    browser = 'Firefox';
  } else if (/Chrome|CriOS/i.test(ua)) {
    browser = 'Chrome';
  } else if (/Safari/i.test(ua)) {
    browser = 'Safari';
  }

  return browser ? `${device} · ${browser}` : device;
}

const ROOM_CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function normalizeRoomCode(raw?: string | null): string {
  if (!raw) return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function generateRoomCode(randomFn: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += ROOM_CODE_CHARS[Math.floor(randomFn() * ROOM_CODE_CHARS.length)];
  }
  return out;
}

export function generateDistinctRoomCode(
  currentCode: string,
  randomFn: () => number = Math.random
): string {
  const normalizedCurrent = normalizeRoomCode(currentCode);
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateRoomCode(randomFn);
    if (candidate !== normalizedCurrent) {
      return candidate;
    }
  }
  return normalizedCurrent === 'HKM3' ? 'KTV8' : 'HKM3';
}

export function resolveTvRoomCode(
  urlRoom?: string | null,
  storage?: StorageLike | null,
  randomFn: () => number = Math.random
): string {
  const store = storage === undefined ? getSafeLocalStorage() : storage;
  const fromUrl = normalizeRoomCode(urlRoom);
  let fromStorage = '';
  if (store) {
    try {
      fromStorage = normalizeRoomCode(store.getItem(TV_ROOM_CODE_STORAGE_KEY));
    } catch {
      fromStorage = '';
    }
  }

  const finalCode = fromUrl || fromStorage || generateRoomCode(randomFn);
  if (store) {
    try {
      store.setItem(TV_ROOM_CODE_STORAGE_KEY, finalCode);
    } catch {
      // ignore
    }
  }
  return finalCode;
}

export function saveTvRoomCode(roomCode: string, storage?: StorageLike | null): string {
  const store = storage === undefined ? getSafeLocalStorage() : storage;
  const normalized = normalizeRoomCode(roomCode);
  if (store && normalized) {
    try {
      store.setItem(TV_ROOM_CODE_STORAGE_KEY, normalized);
    } catch {
      // ignore
    }
  }
  return normalized;
}

export function loadRemoteLastRoom(storage?: StorageLike | null): RemoteLastRoom | null {
  const store = storage === undefined ? getSafeLocalStorage() : storage;
  if (!store) return null;
  try {
    const raw = store.getItem(REMOTE_LAST_ROOM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RemoteLastRoom>;
    const roomCode = normalizeRoomCode(parsed.roomCode);
    if (!roomCode) return null;
    return {
      roomCode,
      deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : '',
      singerName: typeof parsed.singerName === 'string' ? parsed.singerName : 'Khách',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveRemoteLastRoom(
  record: RemoteLastRoom,
  storage?: StorageLike | null
): RemoteLastRoom | null {
  const store = storage === undefined ? getSafeLocalStorage() : storage;
  const roomCode = normalizeRoomCode(record.roomCode);
  if (!roomCode) return null;
  const sanitized: RemoteLastRoom = {
    roomCode,
    deviceId: record.deviceId.trim(),
    singerName: record.singerName.trim() || 'Khách',
    updatedAt: record.updatedAt || Date.now(),
  };
  if (store) {
    try {
      store.setItem(REMOTE_LAST_ROOM_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore
    }
  }
  return sanitized;
}

export function extractRoomCodeInput(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes('room=')) {
      const candidateUrl = /^https?:\/\//i.test(trimmed)
        ? new URL(trimmed)
        : new URL(trimmed.startsWith('?') ? `http://localhost/${trimmed}` : `http://localhost/?${trimmed}`);
      const roomParam = candidateUrl.searchParams.get('room');
      if (roomParam) {
        return normalizeRoomCode(roomParam);
      }
    }
  } catch {
    // Fall back to direct normalization
  }
  return normalizeRoomCode(trimmed);
}

export interface RemoteConnectionDescriptor {
  isTvReady: boolean;
  label: string;
  tone: 'connected' | 'waiting' | 'unpaired' | 'checking';
}

export function getRemoteConnectionStatus(params: {
  roomCode: string;
  connected: boolean;
  roomStateCode?: string | null;
  tvConnected?: boolean;
  checkingLastRoom?: boolean;
}): RemoteConnectionDescriptor {
  const { roomCode, connected, roomStateCode, tvConnected, checkingLastRoom } = params;
  if (!roomCode) {
    return checkingLastRoom
      ? { isTvReady: false, label: 'Đang kiểm tra...', tone: 'checking' }
      : { isTvReady: false, label: 'Nhập mã TV', tone: 'unpaired' };
  }
  const sameRoom = !roomStateCode || roomStateCode === roomCode;
  if (connected && sameRoom && tvConnected) {
    return { isTvReady: true, label: `Phòng ${roomCode}`, tone: 'connected' };
  }
  return { isTvReady: false, label: `Chờ TV · ${roomCode}`, tone: 'waiting' };
}

export function deduplicateRemotes(remotes: ConnectedRemote[]): ConnectedRemote[] {
  const byDevice = new Map<string, ConnectedRemote>();
  for (const remote of remotes) {
    const key = (remote.deviceId || remote.id || '').trim();
    if (!key) continue;
    const prev = byDevice.get(key);
    if (!prev || remote.joinedAt >= prev.joinedAt) {
      byDevice.set(key, remote);
    }
  }
  return Array.from(byDevice.values());
}
