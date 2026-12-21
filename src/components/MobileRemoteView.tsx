import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpToLine,
  Drum,
  FastForward,
  Flame,
  Heart,
  Laugh,
  ListMusic,
  Megaphone,
  Mic,
  MicOff,
  Music2,
  PartyPopper,
  Pause,
  Play,
  Plus,
  Radio,
  Rewind,
  RotateCcw,
  Search,
  Send,
  SkipForward,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { useRoomSocket } from '../hooks/useRoomSocket';
import type { BannerTheme, CheerEvent, YouTubeSong } from '../types/karaoke';
import { BANNER_PRESETS, sanitizeBannerText } from '../utils/cheers';
import {
  extractRoomCodeInput,
  getRemoteConnectionStatus,
  loadRemoteLastRoom,
  saveRemoteLastRoom,
  SINGER_NAME_STORAGE_KEY,
  type RemoteLastRoom,
} from '../utils/deviceIdentity';
import {
  fetchJsonWithRetry,
  isLowEndDeviceProfile,
  SongListCache,
} from '../utils/networkResilience';
import { getSponsorCategoryMeta } from '../utils/youtubeEmbedProxy';
import { SponsorTimelineOverlay } from './SponsorTimelineOverlay';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface MobileRemoteViewProps {
  roomCode: string;
  checkingLastRoom?: boolean;
  onChangeRoomCode: (newCode: string) => void;
}

const CATEGORIES = [
  { id: 'trending', label: 'Thịnh hành' },
  { id: 'bolero', label: 'Bolero' },
  { id: 'duet', label: 'Song ca' },
  { id: 'remix', label: 'Remix' },
  { id: 'international', label: 'Nhạc Ngoại' },
] as const;

const LOGO_URL = '/assets/aistudio/HT_Karaoke_fa08a42c.webp';
const songCatalogCache = new SongListCache({ ttlMs: 15 * 60 * 1000, maxEntries: 30 });

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function MobileRemoteView({
  roomCode,
  checkingLastRoom = false,
  onChangeRoomCode,
}: MobileRemoteViewProps) {
  const [tab, setTab] = useState<'search' | 'queue' | 'controls'>('search');
  const [lastSavedRoom, setLastSavedRoom] = useState<RemoteLastRoom | null>(() =>
    loadRemoteLastRoom()
  );
  const [singerName, setSingerName] = useState<string>(() => {
    try {
      const savedName = localStorage.getItem(SINGER_NAME_STORAGE_KEY);
      if (savedName) return savedName;
      return loadRemoteLastRoom()?.singerName || 'Khách';
    } catch {
      return 'Khách';
    }
  });
  const [roomInput, setRoomInput] = useState(() => roomCode || '');
  const [roomInputError, setRoomInputError] = useState<string | null>(null);
  const [isVerifyingRoom, setIsVerifyingRoom] = useState(false);
  const [showRoomJoin, setShowRoomJoin] = useState(false);
  const pendingConnectedRoomRef = useRef<string | null>(null);

  // Search & Voice Search state
  const [query, setQuery] = useState('');
  const [karaokeOnly, setKaraokeOnly] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('trending');
  const [categoryTrigger, setCategoryTrigger] = useState(0);
  const [results, setResults] = useState<YouTubeSong[]>([]);
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const isLowEndDevice = useMemo(() => isLowEndDeviceProfile(), []);
  const activeSongFetchAbortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestTranscriptRef = useRef('');
  const pauseTimerRef = useRef<number | null>(null);
  const deadlineTimerRef = useRef<number | null>(null);
  const committedRef = useRef(false);

  // Seek scrub state
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);
  const seekPreviewTimerRef = useRef<number | null>(null);
  const [seekPreviewTime, setSeekPreviewTime] = useState<number | null>(null);
  const [customBannerText, setCustomBannerText] = useState('');

  const { roomState, connected, sendMessage, reconnectNow, deviceId } = useRoomSocket({
    roomCode,
    role: 'remote',
    deviceName: singerName,
  });

  const connectionDescriptor = getRemoteConnectionStatus({
    roomCode,
    connected,
    roomStateCode: roomState?.roomCode,
    tvConnected: roomState?.tvConnected,
    checkingLastRoom,
  });

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    if (roomCode) {
      setRoomInput(roomCode);
      setRoomInputError(null);
    }
  }, [roomCode]);

  // Auto-open "Nhập Mã Phòng TV" modal when remote has no room yet after auto-reconnect check
  useEffect(() => {
    if (!checkingLastRoom && !roomCode) {
      setShowRoomJoin(true);
    }
  }, [checkingLastRoom, roomCode]);

  // Persist last successfully connected room alongside deviceId and singerName
  useEffect(() => {
    if (!connected || !roomCode || !roomState || roomState.roomCode !== roomCode) return;
    if (!roomState.tvConnected) return;
    if (pendingConnectedRoomRef.current === roomCode) {
      pendingConnectedRoomRef.current = null;
      showToast(`Đã kết nối TV phòng ${roomCode}!`);
    }
    const saved = saveRemoteLastRoom({
      roomCode,
      deviceId,
      singerName: singerName.trim() || 'Khách',
      updatedAt: Date.now(),
    });
    if (saved) {
      setLastSavedRoom(saved);
    }
  }, [connected, roomCode, roomState, deviceId, singerName, showToast]);

  const verifyAndConnectRoom = useCallback(
    async (rawInput: string) => {
      const cleaned = extractRoomCodeInput(rawInput);
      if (cleaned.length < 2) {
        setRoomInputError('Vui lòng nhập Mã Phòng hợp lệ (từ 2 ký tự trở lên).');
        return;
      }

      setIsVerifyingRoom(true);
      setRoomInputError(null);
      let tvReady = false;
      try {
        const data = await fetchJsonWithRetry<{ tvConnected?: boolean }>(
          `/api/rooms/${encodeURIComponent(cleaned)}/status?_t=${Date.now()}`,
          { retries: 1, timeoutMs: 3200, cache: 'no-store' }
        );
        tvReady = Boolean(data.tvConnected);
      } catch {
        // Proceed straight to WebSocket join (same path as QR scan) so flaky HTTP probes never block pairing
        tvReady = false;
      } finally {
        setIsVerifyingRoom(false);
      }

      pendingConnectedRoomRef.current = tvReady ? null : cleaned;
      if (cleaned === roomCode) {
        reconnectNow();
      } else {
        onChangeRoomCode(cleaned);
      }
      setShowRoomJoin(false);

      if (tvReady) {
        showToast(`Đã kết nối TV phòng ${cleaned}!`);
      } else {
        showToast(`Đã liên kết phòng ${cleaned} · Đang chờ TV online...`);
      }
    },
    [onChangeRoomCode, reconnectNow, roomCode, showToast]
  );

  const sendStageBanner = useCallback(
    (theme: BannerTheme, rawText: string) => {
      const cleanText = sanitizeBannerText(rawText);
      if (!cleanText) {
        showToast('Vui lòng nhập nội dung banner chúc mừng.');
        return false;
      }
      sendMessage({
        type: 'stage:banner',
        theme,
        text: cleanText,
        sender: singerName.trim() || 'Khách',
      });
      if (!connected) {
        showToast('Đang gửi banner (đang kết nối lại)...');
      } else if (roomState && !roomState.tvConnected) {
        showToast(`Đã gửi banner (TV chưa mở phòng ${roomCode})`);
      } else {
        showToast('Đã gửi banner chúc mừng lên TV');
      }
      return true;
    },
    [connected, roomCode, roomState, sendMessage, showToast, singerName]
  );

  // Load initial YouTube catalog with stale-while-revalidate cache & AbortController
  useEffect(() => {
    let active = true;
    activeSongFetchAbortRef.current?.abort();
    const controller = new AbortController();
    activeSongFetchAbortRef.current = controller;

    const cacheKey = `cat:${selectedCategory}`;
    const cached = songCatalogCache.get(cacheKey);
    if (cached && cached.items.length > 0) {
      setResults(cached.items);
      setLoading(false);
      if (cached.isFresh) {
        return () => {
          active = false;
          controller.abort();
        };
      }
    } else {
      setLoading(true);
    }

    const load = async () => {
      try {
        const data = await fetchJsonWithRetry<{ items: YouTubeSong[] }>(
          `/api/youtube/catalog?category=${encodeURIComponent(selectedCategory)}`,
          { retries: 2, timeoutMs: 5500, signal: controller.signal }
        );
        if (!active) return;
        const items = data.items || [];
        if (items.length > 0) {
          songCatalogCache.set(cacheKey, items);
        }
        setResults(items);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError' || !active) return;
        if (!cached) {
          showToast('Mạng yếu, đang giữ danh sách hiện tại.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedCategory, categoryTrigger, showToast]);

  const performSearch = useCallback(
    async (rawQuery: string) => {
      const q = rawQuery.trim();
      if (!q) return;

      activeSongFetchAbortRef.current?.abort();
      const controller = new AbortController();
      activeSongFetchAbortRef.current = controller;

      const cacheKey = `search:${karaokeOnly ? 'k' : 'a'}:${q.toLowerCase()}`;
      const cached = songCatalogCache.get(cacheKey);
      if (cached && cached.items.length > 0) {
        setResults(cached.items);
        setLoading(false);
        if (cached.isFresh) {
          return;
        }
      } else {
        setLoading(true);
      }

      try {
        const data = await fetchJsonWithRetry<{ items: YouTubeSong[] }>(
          `/api/youtube/search?q=${encodeURIComponent(q)}&karaokeOnly=${karaokeOnly ? 'true' : 'false'}`,
          { retries: 2, timeoutMs: 6500, signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        const items = data.items || [];
        if (items.length > 0) {
          songCatalogCache.set(cacheKey, items);
        }
        setResults(items);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!cached) {
          showToast('Tìm kiếm chậm do mạng yếu, vui lòng thử lại.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [karaokeOnly, showToast]
  );

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await performSearch(query);
  };

  const clearVoiceTimers = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (deadlineTimerRef.current !== null) {
      window.clearTimeout(deadlineTimerRef.current);
      deadlineTimerRef.current = null;
    }
  }, []);

  const stopVoiceSearch = useCallback(() => {
    clearVoiceTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, [clearVoiceTimers]);

  const commitVoiceAndSearch = useCallback(
    (spokenText: string) => {
      if (committedRef.current) return;
      const cleaned = spokenText.trim();
      if (!cleaned) return;
      committedRef.current = true;
      setQuery(cleaned);
      setVoiceTranscript(cleaned);
      stopVoiceSearch();
      setTab('search');
      performSearch(cleaned);
    },
    [performSearch, stopVoiceSearch]
  );

  const toggleVoiceSearch = () => {
    if (isListening) {
      if (latestTranscriptRef.current.trim()) {
        commitVoiceAndSearch(latestTranscriptRef.current);
      } else {
        stopVoiceSearch();
      }
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      showToast('Trình duyệt chưa hỗ trợ tìm kiếm bằng giọng nói.');
      return;
    }

    try {
      clearVoiceTimers();
      committedRef.current = false;
      latestTranscriptRef.current = '';

      const recognition = new SpeechRec();
      recognition.lang = 'vi-VN';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      // Hard 2.8s deadline after voice starts so search results appear within 4s
      deadlineTimerRef.current = window.setTimeout(() => {
        if (latestTranscriptRef.current.trim()) {
          commitVoiceAndSearch(latestTranscriptRef.current);
        } else {
          stopVoiceSearch();
          showToast('Chưa nhận được giọng nói, hãy thử lại.');
        }
      }, 2800);

      recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = 0; i < event.results.length; i++) {
          const text = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += text;
          } else {
            interim += text;
          }
        }

        const spoken = (finalText || interim).trim();
        if (spoken) {
          latestTranscriptRef.current = spoken;
          setVoiceTranscript(spoken);
          setQuery(spoken);

          // Auto-commit 900ms after user pauses speaking
          if (pauseTimerRef.current !== null) {
            window.clearTimeout(pauseTimerRef.current);
          }
          pauseTimerRef.current = window.setTimeout(() => {
            commitVoiceAndSearch(spoken);
          }, 900);
        }

        if (finalText.trim()) {
          commitVoiceAndSearch(finalText.trim());
        }
      };

      recognition.onerror = (ev) => {
        if (latestTranscriptRef.current.trim()) {
          commitVoiceAndSearch(latestTranscriptRef.current);
          return;
        }
        stopVoiceSearch();
        if (ev.error === 'not-allowed') {
          showToast('Vui lòng cấp quyền Micro để tìm bài bằng giọng nói.');
        } else if (ev.error === 'no-speech') {
          showToast('Không nghe thấy giọng nói, hãy thử lại.');
        } else {
          showToast('Không nhận diện được giọng nói lúc này.');
        }
      };

      recognition.onend = () => {
        if (latestTranscriptRef.current.trim() && !committedRef.current) {
          commitVoiceAndSearch(latestTranscriptRef.current);
          return;
        }
        clearVoiceTimers();
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setVoiceTranscript('');
      setIsListening(true);
      recognition.start();
    } catch {
      stopVoiceSearch();
      showToast('Không thể khởi động nhận diện giọng nói.');
    }
  };

  useEffect(() => {
    return () => {
      stopVoiceSearch();
    };
  }, [stopVoiceSearch]);

  const handleSaveSingerName = (val: string) => {
    setSingerName(val);
    try {
      localStorage.setItem(SINGER_NAME_STORAGE_KEY, val);
      if (lastSavedRoom && lastSavedRoom.roomCode === roomCode) {
        const updated = saveRemoteLastRoom({
          roomCode,
          deviceId,
          singerName: val.trim() || 'Khách',
          updatedAt: Date.now(),
        });
        if (updated) setLastSavedRoom(updated);
      }
    } catch {
      // ignore
    }
  };

  const currentSong = roomState?.currentSong || null;
  const queue = roomState?.queue || [];
  const playbackState = roomState?.playbackState || 'idle';
  const volume = roomState?.volume ?? 85;
  const isMuted = roomState?.isMuted ?? false;
  const currentTime = roomState?.currentTime ?? 0;
  const duration = roomState?.duration ?? 0;
  const sponsorSegments = roomState?.sponsorSegments || [];
  const sponsorBlockEnabled = roomState?.sponsorBlockEnabled ?? true;

  const displayedTime = isScrubbing
    ? scrubTime
    : seekPreviewTime !== null
      ? seekPreviewTime
      : currentTime;

  const commitSeek = useCallback(
    (targetSec: number) => {
      if (!currentSong) return;
      const maxTime = duration > 0 ? Math.max(0, duration - 1) : Math.max(0, targetSec);
      const clamped = Math.max(0, Math.min(maxTime, Math.round(targetSec)));
      setSeekPreviewTime(clamped);
      if (seekPreviewTimerRef.current !== null) {
        window.clearTimeout(seekPreviewTimerRef.current);
      }
      seekPreviewTimerRef.current = window.setTimeout(() => {
        setSeekPreviewTime(null);
      }, 1300);
      sendMessage({ type: 'player:command', command: 'seek', value: clamped });
    },
    [currentSong, duration, sendMessage]
  );

  useEffect(() => {
    return () => {
      if (seekPreviewTimerRef.current !== null) {
        window.clearTimeout(seekPreviewTimerRef.current);
      }
    };
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#090A0F] text-[#F4F3EF] flex flex-col">
      {/* Compact Sticky Mobile Top Bar (52px) */}
      <header
        className={`sticky top-0 z-30 h-14 px-4 border-b border-white/[0.08] flex items-center justify-between gap-3 ${
          isLowEndDevice ? 'bg-[#0D0F17]' : 'bg-[#0D0F17]/95 backdrop-blur-md'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={LOGO_URL}
            alt="HT Karaoke"
            className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
          />
          <span className="font-display text-base font-bold text-white whitespace-nowrap shrink-0">
            HT Karaoke
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="remote-room-status-btn"
            onClick={() => {
              setRoomInput(roomCode || '');
              setRoomInputError(null);
              setShowRoomJoin(true);
            }}
            className={`min-h-[36px] px-3 py-1 rounded-xl font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all ${
              connectionDescriptor.tone === 'waiting'
                ? 'bg-rose-500/20 border border-rose-400/50 text-rose-200 hover:bg-rose-500/30'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
            }`}
            title="Nhập hoặc đổi mã phòng TV"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                connectionDescriptor.isTvReady
                  ? 'bg-emerald-700'
                  : connectionDescriptor.tone === 'waiting'
                    ? 'bg-rose-400 animate-pulse'
                    : 'bg-slate-900/50'
              }`}
            />
            <span className="font-mono-num">{connectionDescriptor.label}</span>
          </button>
        </div>
      </header>

      {/* Quick 1-Tap Rejoin Banner when dismissed without active room */}
      {!roomCode && !checkingLastRoom && !showRoomJoin && lastSavedRoom && (
        <div
          data-testid="remote-rejoin-banner"
          className="bg-[#131620] border-b border-amber-500/25 px-4 py-3"
        >
          <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs text-slate-300">
              Phòng <span className="font-mono-num font-bold text-amber-400">{lastSavedRoom.roomCode}</span> vừa kết nối gần đây. Chạm để kiểm tra và vào lại:
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="remote-rejoin-banner-btn"
                disabled={isVerifyingRoom}
                onClick={() => {
                  setRoomInput(lastSavedRoom.roomCode);
                  void verifyAndConnectRoom(lastSavedRoom.roomCode);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap active:scale-95 transition-transform"
              >
                Vào lại phòng {lastSavedRoom.roomCode} gần nhất
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoomInputError(null);
                  setShowRoomJoin(true);
                }}
                className="min-h-[40px] px-3 rounded-xl border border-white/15 bg-white/5 text-slate-200 text-xs font-medium hover:bg-white/10 cursor-pointer whitespace-nowrap"
              >
                Nhập mã TV
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Centered "Nhập Mã Phòng TV" Modal */}
      {showRoomJoin && (
        <div
          data-testid="remote-room-modal"
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
            isLowEndDevice ? 'bg-black/85' : 'bg-black/75 backdrop-blur-sm'
          }`}
          onClick={() => {
            if (!isVerifyingRoom) setShowRoomJoin(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="remote-room-modal-title"
            className="w-full max-w-sm bg-[#161B26] border border-white/12 rounded-2xl p-6 sm:p-7 text-center space-y-5 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Đóng hộp thoại nhập mã phòng"
              onClick={() => setShowRoomJoin(false)}
              className="absolute top-3.5 right-3.5 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-2.5 pt-1">
              <h2
                id="remote-room-modal-title"
                className="font-display text-2xl sm:text-[26px] font-bold text-white leading-tight"
              >
                <span aria-hidden="true">🔑 </span>
                Nhập Mã Phòng TV
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Vui lòng nhập Mã Phòng hiển thị trên góc màn hình TV để kết nối chọn bài:
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void verifyAndConnectRoom(roomInput);
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5 text-left">
                <input
                  type="text"
                  data-testid="remote-room-code-input"
                  value={roomInput}
                  onChange={(e) => {
                    setRoomInput(e.target.value);
                    if (roomInputError) setRoomInputError(null);
                  }}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  autoFocus
                  placeholder="Nhập mã phòng (VD: HKM3)"
                  aria-label="Mã phòng TV"
                  className="w-full h-14 px-4 rounded-xl bg-[#0B0F17] border border-slate-500/70 focus:border-cyan-400 font-mono-num text-lg font-semibold text-white uppercase tracking-widest placeholder:text-slate-500 placeholder:tracking-normal placeholder:font-sans outline-none transition-colors"
                />
                {roomInputError && (
                  <p data-testid="remote-room-error" className="text-xs text-rose-400 px-1 leading-relaxed">
                    {roomInputError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isVerifyingRoom}
                data-testid="remote-connect-tv-btn"
                className="w-full sm:w-auto min-w-[200px] h-12 px-6 mx-auto rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-65 text-slate-950 font-bold text-sm shadow-[0_6px_22px_rgba(0,229,255,0.28)] cursor-pointer active:scale-95 transition-all"
              >
                {isVerifyingRoom ? 'Đang kết nối TV...' : 'Kết Nối TV Ngay'}
              </button>
            </form>

            {lastSavedRoom && lastSavedRoom.roomCode !== roomCode && (
              <div className="pt-3 border-t border-white/10 space-y-2">
                <button
                  type="button"
                  data-testid="remote-rejoin-btn"
                  disabled={isVerifyingRoom}
                  onClick={() => {
                    setRoomInput(lastSavedRoom.roomCode);
                    void verifyAndConnectRoom(lastSavedRoom.roomCode);
                  }}
                  className="w-full min-h-[42px] px-4 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-60 text-amber-300 font-semibold text-xs cursor-pointer transition-colors"
                >
                  Vào lại phòng {lastSavedRoom.roomCode} gần nhất
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Scrollable Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-4 pb-44 space-y-5">

        {/* TAB 1: SEARCH & PICK SONGS */}
        {tab === 'search' && (
          <div className="space-y-4">
            <form onSubmit={handleSearch} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm tên bài hát, ca sĩ hoặc dán link YouTube..."
                  className="w-full h-12 pl-10 pr-3 rounded-xl bg-[#131620] border border-white/12 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={toggleVoiceSearch}
                aria-label="Tìm bài hát bằng giọng nói"
                title="Tìm bằng giọng nói"
                className={`min-w-[48px] h-12 px-3 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  isListening
                    ? 'bg-rose-600 border-rose-500 text-white animate-pulse'
                    : 'bg-[#131620] border-white/12 text-amber-400 hover:bg-white/5'
                }`}
              >
                {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
              <button
                type="submit"
                className="h-12 px-5 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 cursor-pointer whitespace-nowrap shrink-0"
              >
                Tìm
              </button>
            </form>

            {isListening && (
              <div className="bg-[#131620] border border-rose-500/35 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mic className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="text-xs text-slate-200 truncate">
                    {voiceTranscript ? `Đang nghe: "${voiceTranscript}"` : 'Đang nghe... hãy nói tên bài hát hoặc ca sĩ'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={stopVoiceSearch}
                  className="text-xs text-slate-400 hover:text-white shrink-0 cursor-pointer"
                >
                  Dừng
                </button>
              </div>
            )}

            {/* Category & Filter Chips */}
            <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1">
              <div className="flex items-center gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.id);
                      setCategoryTrigger((v) => v + 1);
                    }}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === cat.id
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-[#131620] border border-white/10 text-slate-300'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setKaraokeOnly((v) => !v)}
                className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  karaokeOnly
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-white/10 bg-[#131620] text-slate-400'
                }`}
              >
                {karaokeOnly ? 'Lọc Karaoke' : 'Tất cả YT'}
              </button>
            </div>

            {/* Song Results */}
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-24 rounded-2xl bg-[#131620] animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {results.map((song) => (
                  <div
                    key={song.videoId}
                    className="bg-[#131620] border border-white/[0.08] rounded-2xl p-3 flex flex-col justify-between gap-3"
                  >
                    <div className="flex gap-3 items-start">
                      <div className="relative w-24 h-16 rounded-xl overflow-hidden bg-slate-900 shrink-0">
                        <img
                          src={song.thumbnail}
                          alt={song.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/85 text-[10px] font-mono-num text-white">
                          {song.duration}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-medium text-white line-clamp-2 leading-snug">
                          {song.title}
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 truncate">{song.channel}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!roomCode) {
                            setRoomInputError('Vui lòng nhập Mã Phòng TV trước khi chọn bài.');
                            setShowRoomJoin(true);
                            return;
                          }
                          sendMessage({
                            type: 'queue:add',
                            song,
                            requestedBy: singerName,
                          });
                          if (!connected) {
                            showToast(`Đang gửi bài tới phòng ${roomCode}...`);
                          } else if (roomState && !roomState.tvConnected) {
                            showToast(`TV phòng ${roomCode} chưa bật, hãy kiểm tra mã TV.`);
                          } else {
                            showToast('Đã thêm vào hàng chờ');
                          }
                        }}
                        className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Chọn bài</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!roomCode) {
                            setRoomInputError('Vui lòng nhập Mã Phòng TV trước khi chọn bài.');
                            setShowRoomJoin(true);
                            return;
                          }
                          sendMessage({
                            type: 'queue:add',
                            song,
                            requestedBy: singerName,
                            priority: true,
                          });
                          if (!connected) {
                            showToast(`Đang gửi bài tới phòng ${roomCode}...`);
                          } else if (roomState && !roomState.tvConnected) {
                            showToast(`TV phòng ${roomCode} chưa bật, hãy kiểm tra mã TV.`);
                          } else {
                            showToast('Đã ưu tiên lên đầu hàng chờ');
                          }
                        }}
                        className="min-h-[44px] rounded-xl border border-white/12 bg-white/5 text-white font-medium text-xs flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ArrowUpToLine className="w-3.5 h-3.5" />
                        <span>Ưu tiên</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!roomCode) {
                            setRoomInputError('Vui lòng nhập Mã Phòng TV trước khi phát bài.');
                            setShowRoomJoin(true);
                            return;
                          }
                          sendMessage({
                            type: 'queue:play_now',
                            song,
                            requestedBy: singerName,
                          });
                          if (!connected) {
                            showToast(`Đang gửi lệnh phát tới phòng ${roomCode}...`);
                          } else if (roomState && !roomState.tvConnected) {
                            showToast(`TV phòng ${roomCode} chưa bật, hãy kiểm tra mã TV.`);
                          } else {
                            showToast('Đang phát ngay trên TV');
                          }
                        }}
                        className="min-h-[44px] rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-300 font-medium text-xs flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Hát ngay</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: QUEUE MANAGEMENT */}
        {tab === 'queue' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-white">Danh sách chờ ({queue.length})</h2>
                <p className="text-xs text-slate-400">Ưu tiên hoặc xóa bài hát đang xếp hàng</p>
              </div>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => sendMessage({ type: 'queue:clear' })}
                  className="min-h-[40px] px-3 rounded-xl border border-white/12 bg-white/5 text-xs text-slate-300 cursor-pointer"
                >
                  Xóa tất cả
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div className="py-16 text-center bg-[#131620] border border-white/[0.08] rounded-2xl space-y-3">
                <ListMusic className="w-10 h-10 text-slate-500 mx-auto" />
                <p className="text-sm text-slate-400">Chưa có bài hát nào trong hàng chờ.</p>
                <button
                  type="button"
                  onClick={() => setTab('search')}
                  className="min-h-[44px] px-5 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm cursor-pointer"
                >
                  Tìm bài hát ngay
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {queue.map((item, idx) => (
                  <div
                    key={item.id}
                    className="bg-[#131620] border border-white/[0.08] rounded-2xl p-3 flex items-center gap-3"
                  >
                    <span className="font-mono-num text-sm font-semibold text-amber-400 w-6 text-center shrink-0">
                      {idx + 1}
                    </span>
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-16 h-11 rounded-lg object-cover bg-slate-900 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white truncate">{item.title}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {item.requestedBy} · {item.duration}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => sendMessage({ type: 'queue:promote', itemId: item.id })}
                          className="min-w-[44px] min-h-[44px] rounded-xl border border-white/10 bg-white/5 text-amber-400 flex items-center justify-center cursor-pointer"
                          title="Đưa lên đầu"
                        >
                          <ArrowUpToLine className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => sendMessage({ type: 'queue:remove', itemId: item.id })}
                        className="min-w-[44px] min-h-[44px] rounded-xl border border-white/10 bg-white/5 text-rose-400 flex items-center justify-center cursor-pointer"
                        title="Xóa bài"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: REMOTE CONTROL */}
        {tab === 'controls' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Now Playing, Replay & Volume Deck */}
            <div className="bg-[#131620] border border-white/[0.08] rounded-2xl p-5 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-white">Âm thanh &amp; Phát lại</h2>
                <button
                  type="button"
                  disabled={!currentSong}
                  onClick={() => sendMessage({ type: 'player:command', command: 'replay' })}
                  className="min-h-[44px] px-4 rounded-xl border border-white/12 bg-white/5 text-white hover:bg-white/10 disabled:opacity-35 inline-flex items-center gap-2 text-xs font-medium cursor-pointer active:scale-95 transition-transform"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Hát lại</span>
                </button>
              </div>

              {currentSong ? (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-[#090A0F]/80 border border-white/[0.06]">
                  <img
                    src={currentSong.thumbnail}
                    alt={currentSong.title}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-14 h-10 rounded-lg object-cover bg-slate-800 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-amber-400 font-medium">
                      {playbackState === 'paused' ? 'Đang tạm dừng' : 'Đang phát trên TV'}
                    </div>
                    <div className="text-xs font-semibold text-white truncate">{currentSong.title}</div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#090A0F]/60 border border-white/[0.06] text-xs text-slate-400">
                  Chưa có bài hát đang phát. Chọn bài từ tab Tìm bài để bắt đầu.
                </div>
              )}

              {/* Volume Control */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Âm lượng TV</span>
                  <span className="font-mono-num text-amber-400 font-semibold">
                    {isMuted ? 'Đã tắt tiếng' : `${volume}%`}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => sendMessage({ type: 'player:command', command: 'mute' })}
                    className="min-w-[48px] min-h-[48px] rounded-xl border border-white/12 bg-white/5 flex items-center justify-center cursor-pointer"
                  >
                    {isMuted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={isMuted ? 0 : volume}
                    onChange={(e) =>
                      sendMessage({ type: 'player:command', command: 'volume', value: Number(e.target.value) })
                    }
                    className="flex-1 h-2 accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* SponsorBlock Auto-Skip Toggle & Detected Segments */}
              <div className="space-y-2.5 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-white">SponsorBlock tự động bỏ qua</div>
                    <div className="text-[11px] text-slate-400">
                      Tài trợ, mở đầu, kết thúc &amp; đoạn nói ngoài bài hát
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => sendMessage({ type: 'player:command', command: 'sponsorblock' })}
                    aria-pressed={sponsorBlockEnabled}
                    className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                      sponsorBlockEnabled
                        ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                        : 'border-white/12 bg-white/5 text-slate-400'
                    }`}
                  >
                    {sponsorBlockEnabled ? 'Đang bật' : 'Đã tắt'}
                  </button>
                </div>

                {sponsorSegments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {sponsorSegments.map((seg) => {
                      const meta = getSponsorCategoryMeta(seg.category);
                      return (
                        <span
                          key={seg.UUID}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#090A0F] border border-white/10 text-[11px] text-slate-300 font-mono-num"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span>
                            {meta.label} ({formatSeconds(seg.segment[0])}–{formatSeconds(seg.segment[1])})
                          </span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Cheer Reactions & Singer Identity */}
            <div className="bg-[#131620] border border-white/[0.08] rounded-2xl p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <h2 className="font-display text-lg font-bold text-white">Hiệu ứng cổ vũ lên TV</h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Chạm để phát âm thanh &amp; hiệu ứng cổ vũ trực tiếp lên màn hình TV.
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                  {(
                    [
                      { kind: 'applause', label: 'Vỗ tay', Icon: Sparkles, color: 'text-amber-400' },
                      { kind: 'cheer', label: 'Cổ vũ', Icon: Megaphone, color: 'text-emerald-400' },
                      { kind: 'laugh', label: 'Cười', Icon: Laugh, color: 'text-yellow-300' },
                      { kind: 'awesome', label: 'Quá đỉnh', Icon: Star, color: 'text-amber-300' },
                      { kind: 'fire', label: 'Cháy', Icon: Flame, color: 'text-rose-400' },
                      { kind: 'dj_horn', label: 'Còi DJ', Icon: Radio, color: 'text-sky-400' },
                      { kind: 'heart', label: 'Thả tim', Icon: Heart, color: 'text-pink-400' },
                      { kind: 'encore', label: 'Hát thêm', Icon: Music2, color: 'text-amber-400' },
                      { kind: 'whistle', label: 'Huýt sáo', Icon: Wind, color: 'text-cyan-300' },
                      { kind: 'drumroll', label: 'Trống dồn', Icon: Drum, color: 'text-orange-400' },
                      { kind: 'kiss', label: 'Hôn gió', emojiIcon: '😘', color: 'text-rose-300' },
                    ] satisfies Array<{
                      kind: CheerEvent['kind'];
                      label: string;
                      Icon?: typeof Sparkles;
                      emojiIcon?: string;
                      color: string;
                    }>
                  ).map(({ kind, label, Icon, emojiIcon, color }) => (
                    <button
                      key={kind}
                      type="button"
                      data-testid={`remote-cheer-${kind}`}
                      onClick={() => {
                        sendMessage({
                          type: 'stage:cheer',
                          kind,
                          sender: singerName.trim() || 'Khách',
                        });
                        if (!connected) {
                          showToast(`Đang gửi ${label} (đang kết nối lại)...`);
                        } else if (roomState && !roomState.tvConnected) {
                          showToast(`Đã gửi ${label} (TV chưa mở phòng ${roomCode})`);
                        } else {
                          showToast(`Đã gửi ${label} lên TV`);
                        }
                      }}
                      className="min-h-[54px] px-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
                    >
                      {emojiIcon ? (
                        <span className="text-base leading-none" aria-hidden="true">
                          {emojiIcon}
                        </span>
                      ) : (
                        Icon && <Icon className={`w-4 h-4 ${color}`} />
                      )}
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/10">
                <label className="block text-xs text-slate-400">Tên người chọn bài</label>
                <input
                  type="text"
                  value={singerName}
                  onChange={(e) => handleSaveSingerName(e.target.value)}
                  placeholder="Nhập tên của bạn"
                  className="w-full h-11 px-3 rounded-xl bg-[#090A0F] border border-white/15 text-sm text-white"
                />
              </div>
            </div>

            {/* Celebration Banners to TV (compact) */}
            <div
              data-testid="remote-banner-card"
              className="md:col-span-2 bg-[#131620] border border-white/[0.08] rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <PartyPopper className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Banner chúc mừng lên TV</span>
                </h2>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Chọn mẫu hoặc tự viết
                </span>
              </div>

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-1.5">
                {BANNER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`remote-banner-preset-${preset.id}`}
                    onClick={() => sendStageBanner(preset.theme, preset.text)}
                    className="w-full sm:w-auto px-2.5 py-1.5 rounded-lg border border-amber-500/25 bg-gradient-to-r from-amber-500/10 to-rose-500/10 hover:from-amber-500/20 hover:to-rose-500/20 text-left inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all"
                  >
                    <span className="text-sm leading-none shrink-0">{preset.emoji}</span>
                    <span className="text-xs font-medium text-white leading-tight truncate sm:whitespace-normal">
                      {preset.text}
                    </span>
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (sendStageBanner('custom', customBannerText)) {
                    setCustomBannerText('');
                  }
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={customBannerText}
                  onChange={(e) => setCustomBannerText(e.target.value)}
                  maxLength={120}
                  placeholder="Nhập lời chúc gửi lên TV..."
                  aria-label="Nội dung banner tùy chọn"
                  className="flex-1 h-10 px-3 rounded-xl bg-[#090A0F] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 outline-none"
                />
                <button
                  type="submit"
                  data-testid="remote-banner-submit"
                  className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 active:scale-95 transition-transform"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Gửi</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-36 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs shadow-xl whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Fixed Bottom Dock: Toolbar (Tìm bài, Hàng chờ, Điều khiển) above Playback & Seek Controls */}
      <div
        className={`fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] ${
          isLowEndDevice ? 'bg-[#0D0F17]' : 'bg-[#0D0F17]/96 backdrop-blur-md'
        }`}
      >
        {/* Row 1: Navigation Toolbar */}
        <nav className="h-12 grid grid-cols-3 items-center border-b border-white/[0.06] max-w-5xl mx-auto">
          <button
            type="button"
            onClick={() => setTab('search')}
            className={`h-full flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              tab === 'search' ? 'text-amber-400 font-semibold' : 'text-slate-400'
            }`}
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className="text-xs">Tìm bài</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`h-full flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              tab === 'queue' ? 'text-amber-400 font-semibold' : 'text-slate-400'
            }`}
          >
            <ListMusic className="w-4 h-4 shrink-0" />
            <span className="text-xs">Hàng chờ ({queue.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('controls')}
            className={`h-full flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              tab === 'controls' ? 'text-amber-400 font-semibold' : 'text-slate-400'
            }`}
          >
            <Sliders className="w-4 h-4 shrink-0" />
            <span className="text-xs">Điều khiển</span>
          </button>
        </nav>

        {/* Row 2: Tạm dừng, Qua bài, Tua bài placed below the Toolbar */}
        <div className="max-w-5xl mx-auto px-3 py-2 space-y-1.5">
          {/* Seek Slider Row with SponsorBlock Timeline Markers */}
          <div className="flex items-center gap-2.5">
            <span className="font-mono-num text-[11px] text-slate-400 w-9 text-right shrink-0">
              {formatSeconds(displayedTime)}
            </span>
            <div className="relative flex-1 flex items-center">
              <SponsorTimelineOverlay
                segments={sponsorSegments}
                duration={duration}
                enabled={sponsorBlockEnabled}
              />
              <input
                type="range"
                min={0}
                max={duration > 0 ? Math.floor(duration) : 100}
                value={duration > 0 ? Math.min(Math.floor(duration), Math.floor(displayedTime)) : 0}
                disabled={!currentSong || duration <= 0}
                onPointerDown={() => {
                  setIsScrubbing(true);
                  setScrubTime(displayedTime);
                }}
                onTouchStart={() => {
                  setIsScrubbing(true);
                  setScrubTime(displayedTime);
                }}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setScrubTime(val);
                  if (!isScrubbing) {
                    commitSeek(val);
                  }
                }}
                onPointerUp={(e) => {
                  const val = Number((e.target as HTMLInputElement).value);
                  setIsScrubbing(false);
                  commitSeek(val);
                }}
                onTouchEnd={(e) => {
                  const val = Number((e.target as HTMLInputElement).value);
                  setIsScrubbing(false);
                  commitSeek(val);
                }}
                aria-label="Thanh tua bài hát"
                className="relative z-20 w-full h-2 accent-amber-500 cursor-pointer disabled:opacity-35"
              />
            </div>
            <span className="font-mono-num text-[11px] text-slate-400 w-9 shrink-0">
              {formatSeconds(duration)}
            </span>
          </div>

          {/* Transport Buttons: Tua lùi, Tạm dừng/Phát, Tua tới, Qua bài */}
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              disabled={!currentSong}
              onClick={() => commitSeek(displayedTime - 15)}
              className="min-h-[44px] px-2 rounded-xl border border-white/12 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-35 flex items-center justify-center gap-1 text-xs font-medium cursor-pointer active:scale-95 transition-transform whitespace-nowrap"
              title="Tua lùi 15 giây"
            >
              <Rewind className="w-4 h-4 shrink-0" />
              <span>-15s</span>
            </button>

            <button
              type="button"
              disabled={!currentSong}
              onClick={() => sendMessage({ type: 'player:command', command: 'toggle' })}
              className="min-h-[44px] px-2 rounded-xl bg-amber-500 text-slate-950 font-semibold hover:bg-amber-400 disabled:opacity-35 flex items-center justify-center gap-1 text-xs cursor-pointer active:scale-95 transition-transform whitespace-nowrap"
              aria-label={playbackState === 'playing' ? 'Tạm dừng' : 'Phát'}
            >
              {playbackState === 'playing' ? (
                <>
                  <Pause className="w-4 h-4 shrink-0" />
                  <span>Tạm dừng</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 shrink-0" />
                  <span>Phát</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!currentSong}
              onClick={() => commitSeek(displayedTime + 15)}
              className="min-h-[44px] px-2 rounded-xl border border-white/12 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-35 flex items-center justify-center gap-1 text-xs font-medium cursor-pointer active:scale-95 transition-transform whitespace-nowrap"
              title="Tua tới 15 giây"
            >
              <FastForward className="w-4 h-4 shrink-0" />
              <span>+15s</span>
            </button>

            <button
              type="button"
              disabled={!currentSong && queue.length === 0}
              onClick={() => sendMessage({ type: 'player:command', command: 'next' })}
              className="min-h-[44px] px-2 rounded-xl border border-white/12 bg-white/5 text-white hover:bg-white/10 disabled:opacity-35 flex items-center justify-center gap-1 text-xs font-medium cursor-pointer active:scale-95 transition-transform whitespace-nowrap"
              aria-label="Qua bài"
            >
              <SkipForward className="w-4 h-4 shrink-0" />
              <span>Qua bài</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
