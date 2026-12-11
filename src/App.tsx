import { useEffect, useState } from 'react';
import { TvStageView } from './components/TvStageView';
import { MobileRemoteView } from './components/MobileRemoteView';

function generateRoomCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getInitialAppMode(): { mode: 'tv' | 'remote'; roomCode: string } {
  const params = new URLSearchParams(window.location.search);
  const urlMode = params.get('mode');
  const urlRoom = params.get('room')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

  if (urlMode === 'remote') {
    return {
      mode: 'remote',
      roomCode: urlRoom || 'KTV8',
    };
  }

  let storedRoom = '';
  try {
    storedRoom = sessionStorage.getItem('karastage_tv_room') || '';
  } catch {
    storedRoom = '';
  }

  const finalRoom = urlRoom || storedRoom || generateRoomCode();
  try {
    sessionStorage.setItem('karastage_tv_room', finalRoom);
  } catch {
    // ignore
  }

  return { mode: 'tv', roomCode: finalRoom };
}

export default function App() {
  const [initial] = useState(getInitialAppMode);
  const [mode] = useState<'tv' | 'remote'>(initial.mode);
  const [roomCode, setRoomCode] = useState<string>(initial.roomCode);

  // Sync URL query params cleanly without full page reload
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', mode);
    url.searchParams.set('room', roomCode);
    window.history.replaceState({}, '', url.toString());
  }, [mode, roomCode]);

  if (mode === 'remote') {
    return (
      <MobileRemoteView
        roomCode={roomCode}
        onChangeRoomCode={(code) => setRoomCode(code)}
      />
    );
  }

  return <TvStageView roomCode={roomCode} />;
}
