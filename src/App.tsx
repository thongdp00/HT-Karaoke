import { useEffect, useRef, useState } from 'react';
import { TvStageView } from './components/TvStageView';
import { MobileRemoteView } from './components/MobileRemoteView';
import {
  getOrCreateDeviceId,
  loadRemoteLastRoom,
  normalizeRoomCode,
  resolveTvRoomCode,
  type RemoteLastRoom,
} from './utils/deviceIdentity';
import { fetchJsonWithRetry } from './utils/networkResilience';

interface InitialAppState {
  mode: 'tv' | 'remote';
  roomCode: string;
  hasExplicitUrlRoom: boolean;
  lastSavedRoom: RemoteLastRoom | null;
}

function getInitialAppMode(): InitialAppState {
  // Always ensure device UUID exists in localStorage on first launch
  getOrCreateDeviceId();

  const params = new URLSearchParams(window.location.search);
  const urlMode = params.get('mode');
  const urlRoom = normalizeRoomCode(params.get('room'));

  if (urlMode === 'remote') {
    const lastSavedRoom = loadRemoteLastRoom();
    return {
      mode: 'remote',
      roomCode: urlRoom || '',
      hasExplicitUrlRoom: Boolean(urlRoom),
      lastSavedRoom,
    };
  }

  const finalRoom = resolveTvRoomCode(urlRoom);
  return {
    mode: 'tv',
    roomCode: finalRoom,
    hasExplicitUrlRoom: Boolean(urlRoom),
    lastSavedRoom: null,
  };
}

export default function App() {
  const [initial] = useState<InitialAppState>(getInitialAppMode);
  const [mode] = useState<'tv' | 'remote'>(initial.mode);
  const [roomCode, setRoomCode] = useState<string>(initial.roomCode);
  const manualRoomOverrideRef = useRef(false);
  const [checkingLastRoom, setCheckingLastRoom] = useState<boolean>(
    () => initial.mode === 'remote' && !initial.hasExplicitUrlRoom && Boolean(initial.lastSavedRoom)
  );

  // When remote opens without ?room=, check if last connected room is currently active and auto-connect
  useEffect(() => {
    if (mode !== 'remote' || initial.hasExplicitUrlRoom || !initial.lastSavedRoom) {
      return;
    }
    let active = true;
    const controller = new AbortController();
    const targetCode = initial.lastSavedRoom.roomCode;

    fetchJsonWithRetry<{ active?: boolean; tvConnected?: boolean }>(
      `/api/rooms/${encodeURIComponent(targetCode)}/status?_t=${Date.now()}`,
      { retries: 1, timeoutMs: 3500, signal: controller.signal, cache: 'no-store' }
    )
      .then((data) => {
        if (!active || manualRoomOverrideRef.current) return;
        if (data && data.tvConnected) {
          setRoomCode(targetCode);
        }
      })
      .catch(() => {
        // Leave roomCode empty so user can tap "Vào lại phòng [MÃ_PHÒNG] gần nhất"
      })
      .finally(() => {
        if (active) setCheckingLastRoom(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [mode, initial.hasExplicitUrlRoom, initial.lastSavedRoom]);

  // Sync URL query params cleanly without full page reload
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', mode);
    if (roomCode) {
      url.searchParams.set('room', roomCode);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  }, [mode, roomCode]);

  if (mode === 'remote') {
    return (
      <MobileRemoteView
        roomCode={roomCode}
        checkingLastRoom={checkingLastRoom}
        onChangeRoomCode={(code) => {
          const normalized = normalizeRoomCode(code);
          if (normalized) {
            manualRoomOverrideRef.current = true;
            setCheckingLastRoom(false);
            setRoomCode(normalized);
          }
        }}
      />
    );
  }

  return <TvStageView roomCode={roomCode} />;
}
