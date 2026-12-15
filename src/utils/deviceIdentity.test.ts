import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deduplicateRemotes,
  detectDeviceType,
  DEVICE_ID_STORAGE_KEY,
  extractRoomCodeInput,
  generateDistinctRoomCode,
  getOrCreateDeviceId,
  getRemoteConnectionStatus,
  loadRemoteLastRoom,
  REMOTE_LAST_ROOM_STORAGE_KEY,
  resolveTvRoomCode,
  saveRemoteLastRoom,
  saveTvRoomCode,
  TV_ROOM_CODE_STORAGE_KEY,
} from './deviceIdentity.ts';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('getOrCreateDeviceId creates and persists a stable UUID across reloads', () => {
  const storage = createMemoryStorage();
  const id1 = getOrCreateDeviceId(storage);
  const id2 = getOrCreateDeviceId(storage);
  assert.ok(id1.length >= 16);
  assert.equal(id1, id2);
  assert.equal(storage.getItem(DEVICE_ID_STORAGE_KEY), id1);
});

test('detectDeviceType classifies Smart TV, iPhone, iPad, Android, and PC with browser', () => {
  assert.equal(
    detectDeviceType('Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) AppleWebKit/537.36 Chrome/94.0'),
    'Smart TV · Tizen'
  );
  assert.equal(
    detectDeviceType('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1'),
    'iPhone · Safari'
  );
  assert.equal(
    detectDeviceType('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36'),
    'Android · Chrome'
  );
  assert.equal(
    detectDeviceType('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36', 'MacIntel', 5),
    'iPad · Chrome'
  );
  assert.equal(
    detectDeviceType('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'),
    'PC · Chrome'
  );
});

test('resolveTvRoomCode persists generated 4-char code and restores it when URL omits room', () => {
  const storage = createMemoryStorage();
  const firstCode = resolveTvRoomCode(null, storage, () => 0.25);
  assert.equal(firstCode.length, 4);
  assert.equal(storage.getItem(TV_ROOM_CODE_STORAGE_KEY), firstCode);

  const restored = resolveTvRoomCode('', storage, () => 0.9);
  assert.equal(restored, firstCode);

  const explicit = resolveTvRoomCode('ab9x', storage);
  assert.equal(explicit, 'AB9X');
  assert.equal(storage.getItem(TV_ROOM_CODE_STORAGE_KEY), 'AB9X');

  const resetCode = generateDistinctRoomCode('AB9X');
  assert.notEqual(resetCode, 'AB9X');
  assert.equal(resetCode.length, 4);
  saveTvRoomCode(resetCode, storage);
  assert.equal(resolveTvRoomCode(null, storage), resetCode);
});

test('saveRemoteLastRoom and loadRemoteLastRoom persist roomCode, deviceId, and singerName', () => {
  const storage = createMemoryStorage();
  assert.equal(loadRemoteLastRoom(storage), null);

  saveRemoteLastRoom(
    {
      roomCode: 'hkm3',
      deviceId: 'dev-uuid-1234',
      singerName: 'Minh Anh',
      updatedAt: 1700000000000,
    },
    storage
  );

  const loaded = loadRemoteLastRoom(storage);
  assert.deepEqual(loaded, {
    roomCode: 'HKM3',
    deviceId: 'dev-uuid-1234',
    singerName: 'Minh Anh',
    updatedAt: 1700000000000,
  });
  assert.ok(storage.getItem(REMOTE_LAST_ROOM_STORAGE_KEY));
});

test('deduplicateRemotes collapses duplicate connections sharing the same deviceId', () => {
  const deduped = deduplicateRemotes([
    { id: 'c_1', deviceId: 'uuid-a', name: 'Khách', deviceType: 'iPhone · Safari', joinedAt: 100 },
    { id: 'c_2', deviceId: 'uuid-a', name: 'Lan Anh', deviceType: 'iPhone · Safari', joinedAt: 200 },
    { id: 'c_3', deviceId: 'uuid-b', name: 'Tuấn', deviceType: 'Android · Chrome', joinedAt: 150 },
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped.find((r) => r.deviceId === 'uuid-a')?.name, 'Lan Anh');
  assert.equal(deduped.find((r) => r.deviceId === 'uuid-b')?.name, 'Tuấn');
});

test('extractRoomCodeInput extracts codes from plain text and pasted QR URLs', () => {
  assert.equal(extractRoomCodeInput(' hkm3 '), 'HKM3');
  assert.equal(extractRoomCodeInput('16-36'), '1636');
  assert.equal(extractRoomCodeInput('https://example.com/?mode=remote&room=ab9x'), 'AB9X');
  assert.equal(extractRoomCodeInput('mode=remote&room=ktv8'), 'KTV8');
});

test('getRemoteConnectionStatus accurately reflects unpaired, waiting-for-TV, and connected states', () => {
  assert.deepEqual(
    getRemoteConnectionStatus({ roomCode: '', connected: false, checkingLastRoom: false }),
    { isTvReady: false, label: 'Nhập mã TV', tone: 'unpaired' }
  );
  assert.deepEqual(
    getRemoteConnectionStatus({ roomCode: '', connected: false, checkingLastRoom: true }),
    { isTvReady: false, label: 'Đang kiểm tra...', tone: 'checking' }
  );
  assert.deepEqual(
    getRemoteConnectionStatus({
      roomCode: 'HKM3',
      connected: true,
      roomStateCode: 'HKM3',
      tvConnected: false,
    }),
    { isTvReady: false, label: 'Chờ TV · HKM3', tone: 'waiting' }
  );
  assert.deepEqual(
    getRemoteConnectionStatus({
      roomCode: 'HKM3',
      connected: true,
      roomStateCode: 'HKM3',
      tvConnected: true,
    }),
    { isTvReady: true, label: 'Phòng HKM3', tone: 'connected' }
  );
});
