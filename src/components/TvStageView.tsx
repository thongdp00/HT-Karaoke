import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FastForward,
  ListMusic,
  Maximize2,
  Minimize2,
  Monitor,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  SkipForward,
  Smartphone,
  Trash2,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import { useRoomSocket } from '../hooks/useRoomSocket';
import type { BannerEvent, CheerEvent } from '../types/karaoke';
import { playBannerSound, playCheerSound, unlockCheerAudio } from '../utils/cheerSounds';
import {
  appendCheerEvent,
  getBannerThemeMeta,
  removeCheerEvent,
} from '../utils/cheers';
import { isLowEndDeviceProfile } from '../utils/networkResilience';
import { StageCheerBurst } from './StageCheerBurst';
import { preloadYouTubeIframeAPI, YouTubeStagePlayer } from './YouTubeStagePlayer';

interface TvStageViewProps {
  roomCode: string;
}

const LOGO_URL = '/assets/aistudio/HT_Karaoke_fa08a42c.webp';

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TvStageView({ roomCode }: TvStageViewProps) {
  const [showQrModal, setShowQrModal] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );
  const [toolbarVisible, setToolbarVisible] = useState<boolean>(true);
  const [hasUserInteracted, setHasUserInteracted] = useState<boolean>(
    () => typeof navigator !== 'undefined' && Boolean(navigator.userActivation?.hasBeenActive)
  );
  const [cheers, setCheers] = useState<CheerEvent[]>([]);
  const [activeBanner, setActiveBanner] = useState<BannerEvent | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);
  const [seekPreviewTime, setSeekPreviewTime] = useState<number | null>(null);
  const isLowEndDevice = useMemo(() => isLowEndDeviceProfile(), []);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const prevSongIdRef = useRef<string | null>(null);
  const userExitedFsRef = useRef(false);
  const hasUserInteractedRef = useRef(hasUserInteracted);
  const justUnlockedRef = useRef(false);
  const hideToolbarTimerRef = useRef<number | null>(null);
  const seekPreviewTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const displayedTimeRef = useRef(0);

  const handleIncomingCheer = useCallback((cheer: CheerEvent) => {
    playCheerSound(cheer.kind);
    setCheers((prev) => appendCheerEvent(prev, cheer, 6));
    window.setTimeout(() => {
      setCheers((prev) => removeCheerEvent(prev, cheer.id));
    }, 3800);
  }, []);

  const handleIncomingBanner = useCallback((banner: BannerEvent) => {
    playBannerSound(banner.theme);
    setActiveBanner(banner);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setActiveBanner((curr) => (curr?.id === banner.id ? null : curr));
      bannerTimerRef.current = null;
    }, 7500);
  }, []);

  const { roomState, connected, sendMessage } = useRoomSocket({
    roomCode,
    role: 'tv',
    deviceName: 'Android TV Stage',
    onCheer: handleIncomingCheer,
    onBanner: handleIncomingBanner,
  });

  const remoteUrl = useMemo(() => {
    return `${window.location.origin}/?mode=remote&room=${roomCode}`;
  }, [roomCode]);

  const currentSong = roomState?.currentSong || null;
  const queue = roomState?.queue || [];
  const playbackState = roomState?.playbackState || 'idle';
  const volume = roomState?.volume ?? 85;
  const isMuted = roomState?.isMuted ?? false;
  const currentTime = roomState?.currentTime ?? 0;
  const duration = roomState?.duration ?? 0;
  const remotes = roomState?.remotes || [];
  const remoteCount = remotes.length;
  const hasActiveSong = Boolean(currentSong);

  const displayedTime = isScrubbing
    ? scrubTime
    : seekPreviewTime !== null
      ? seekPreviewTime
      : currentTime;
  displayedTimeRef.current = displayedTime;

  const enterBrowserFullscreen = useCallback(async () => {
    const target = stageContainerRef.current ?? document.documentElement;
    if (!target || document.fullscreenElement) return;
    try {
      if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else {
        const webkitTarget = target as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        if (typeof webkitTarget.webkitRequestFullscreen === 'function') {
          await webkitTarget.webkitRequestFullscreen();
        }
      }
    } catch {
      // Browser may block automatic fullscreen without a direct user gesture or in restricted frames
    }
  }, []);

  // Preload YouTube IFrame API on TV launch so the very first selected song starts instantaneously
  useEffect(() => {
    preloadYouTubeIframeAPI();
  }, []);

  // Track first user interaction globally (TV remote D-pad keydown, click, or touch)
  useEffect(() => {
    const markInteracted = () => {
      unlockCheerAudio();
      if (!hasUserInteractedRef.current) {
        hasUserInteractedRef.current = true;
        justUnlockedRef.current = true;
        window.setTimeout(() => {
          justUnlockedRef.current = false;
        }, 0);
        setHasUserInteracted(true);
      }
    };

    window.addEventListener('keydown', markInteracted, { capture: true });
    window.addEventListener('click', markInteracted, { capture: true });
    window.addEventListener('touchstart', markInteracted, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', markInteracted, { capture: true });
      window.removeEventListener('click', markInteracted, { capture: true });
      window.removeEventListener('touchstart', markInteracted, { capture: true });
    };
  }, []);

  // Auto-trigger browser Fullscreen when starting playback of the first song
  useEffect(() => {
    const songId = currentSong?.id || null;
    if (songId && !prevSongIdRef.current) {
      userExitedFsRef.current = false;
      setShowQrModal(false);
      void enterBrowserFullscreen();
    } else if (songId && songId !== prevSongIdRef.current) {
      setShowQrModal(false);
    } else if (!songId && prevSongIdRef.current) {
      userExitedFsRef.current = false;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
    prevSongIdRef.current = songId;
  }, [currentSong?.id, enterBrowserFullscreen]);

  const shouldAutoHideToolbar = hasActiveSong || isBrowserFullscreen;

  const clearHideToolbarTimer = useCallback(() => {
    if (hideToolbarTimerRef.current !== null) {
      window.clearTimeout(hideToolbarTimerRef.current);
      hideToolbarTimerRef.current = null;
    }
  }, []);

  const scheduleHideToolbar = useCallback(
    (delayMs = 2000) => {
      clearHideToolbarTimer();
      if (!shouldAutoHideToolbar || showQueueDrawer || showQrModal || isScrubbing) return;
      hideToolbarTimerRef.current = window.setTimeout(() => {
        setToolbarVisible(false);
      }, delayMs);
    },
    [clearHideToolbarTimer, shouldAutoHideToolbar, showQueueDrawer, showQrModal, isScrubbing]
  );

  const revealToolbar = useCallback(
    (delayMs = 3000) => {
      setToolbarVisible(true);
      scheduleHideToolbar(delayMs);
    },
    [scheduleHideToolbar]
  );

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
      if (shouldAutoHideToolbar) {
        revealToolbar(3000);
      }
      sendMessage({ type: 'player:command', command: 'seek', value: clamped });
    },
    [currentSong, duration, sendMessage, shouldAutoHideToolbar, revealToolbar]
  );

  useEffect(() => {
    return () => {
      if (seekPreviewTimerRef.current !== null) {
        window.clearTimeout(seekPreviewTimerRef.current);
      }
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  // Keep bottom toolbar hidden while a song is playing (reveal only on TV mouse/touch/key interaction)
  useEffect(() => {
    if (!shouldAutoHideToolbar) {
      clearHideToolbarTimer();
      setToolbarVisible(true);
      return;
    }

    if (showQueueDrawer || showQrModal || isScrubbing) {
      clearHideToolbarTimer();
      setToolbarVisible(true);
      return;
    }

    clearHideToolbarTimer();
    setToolbarVisible(false);
    return () => {
      clearHideToolbarTimer();
    };
  }, [
    shouldAutoHideToolbar,
    currentSong?.id,
    isBrowserFullscreen,
    showQueueDrawer,
    showQrModal,
    isScrubbing,
    clearHideToolbarTimer,
  ]);

  // Sync browser Fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsBrowserFullscreen(active);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleBrowserFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        userExitedFsRef.current = true;
        await document.exitFullscreen();
      } else {
        userExitedFsRef.current = false;
        await enterBrowserFullscreen();
      }
    } catch {
      // Ignore fullscreen toggle rejection
    }
  }, [enterBrowserFullscreen]);

  // Android TV Remote / Keyboard media shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldAutoHideToolbar) {
        revealToolbar(3000);
      }

      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'MediaPlayPause' || e.key === ' ') {
        e.preventDefault();
        if (!justUnlockedRef.current) {
          sendMessage({ type: 'player:command', command: 'toggle' });
        }
      } else if (e.key === 'MediaTrackNext') {
        e.preventDefault();
        sendMessage({ type: 'player:command', command: 'next' });
      } else if (e.key === 'ArrowLeft' || e.key === 'MediaRewind') {
        if (currentSong) {
          e.preventDefault();
          commitSeek(displayedTimeRef.current - 15);
        }
      } else if (e.key === 'ArrowRight' || e.key === 'MediaFastForward') {
        if (currentSong) {
          e.preventDefault();
          commitSeek(displayedTimeRef.current + 15);
        }
      } else if (e.key === 'm' || e.key === 'M') {
        sendMessage({ type: 'player:command', command: 'mute' });
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleBrowserFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    sendMessage,
    toggleBrowserFullscreen,
    shouldAutoHideToolbar,
    revealToolbar,
    currentSong,
    commitSeek,
  ]);

  const handleSongEnded = useCallback(() => {
    sendMessage({ type: 'player:ended' });
  }, [sendMessage]);

  const handlePlaybackError = useCallback(() => {
    // Keep Video Player surface completely clean without overlaying error banners
  }, []);

  const handleUserInteract = useCallback(() => {
    hasUserInteractedRef.current = true;
    setHasUserInteracted(true);
    if (!document.fullscreenElement && !userExitedFsRef.current) {
      void enterBrowserFullscreen();
    }
  }, [enterBrowserFullscreen]);

  const isToolbarShown =
    !shouldAutoHideToolbar || toolbarVisible || showQueueDrawer || showQrModal || isScrubbing;

  return (
    <div
      ref={stageContainerRef}
      onMouseMove={() => {
        if (shouldAutoHideToolbar) revealToolbar(3000);
      }}
      onTouchStart={() => {
        if (shouldAutoHideToolbar) revealToolbar(3000);
      }}
      className="min-h-screen w-full bg-[#090A0F] text-[#F4F3EF] flex flex-col select-none relative"
    >
      {/* Top Bar (only shown on idle screen before a song is selected) */}
      {!hasActiveSong && (
        <header className="flex items-center justify-between gap-8 px-6 lg:px-8 h-16 border-b border-white/[0.08] bg-[#0D0F17] shrink-0 z-20">
          <div className="flex items-center gap-3 font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            <img
              src={LOGO_URL}
              alt="HT Karaoke"
              className="w-10 h-10 rounded-lg object-cover border border-white/15 shrink-0"
            />
            <span>HT Karaoke</span>
          </div>
        </header>
      )}

      {/* Main Stage Area */}
      <main className="flex-1 flex flex-col min-h-0 relative bg-black">
        {currentSong ? (
          <div className="fixed inset-0 w-[100vw] h-[100vh] z-[9999] bg-black overflow-hidden">
            <YouTubeStagePlayer
              songId={currentSong.id}
              videoId={currentSong.videoId}
              songTitle={currentSong.title}
              playbackState={playbackState}
              volume={volume}
              isMuted={isMuted}
              hasUserInteracted={hasUserInteracted}
              isLowEndDevice={isLowEndDevice}
              seekRequest={roomState?.seekRequest || null}
              replaySeq={roomState?.replaySeq || 0}
              sponsorSegments={roomState?.sponsorSegments || []}
              sponsorBlockEnabled={roomState?.sponsorBlockEnabled ?? true}
              onProgress={(cur, dur, st) => {
                sendMessage({
                  type: 'player:progress',
                  currentTime: cur,
                  duration: dur,
                  playbackState: st,
                });
              }}
              onEnded={handleSongEnded}
              onPlaybackError={handlePlaybackError}
              onResume={() => {
                handleUserInteract();
                sendMessage({ type: 'player:command', command: 'play' });
              }}
              onNext={() => sendMessage({ type: 'player:command', command: 'next' })}
              onUserInteract={handleUserInteract}
            />
          </div>
        ) : (
          /* Idle TV Stage Screen: QR Only */
          <div className="relative flex-1 flex items-center justify-center overflow-hidden p-6">
            <img
              src="/src/assets/images/karaoke_lounge_stage_1796891427521.jpg"
              alt="Không gian sân khấu HT Karaoke"
              className="absolute inset-0 w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-[#090A0F]/78" />

            <div className="relative z-10 w-full max-w-sm bg-[#131620]/95 border border-white/12 rounded-2xl p-7 text-center space-y-5 shadow-2xl">
              <div className="flex items-center justify-center gap-2.5">
                <img
                  src={LOGO_URL}
                  alt="HT Karaoke"
                  className="w-9 h-9 rounded-lg object-cover border border-white/15"
                />
                <span className="font-display text-base font-semibold text-white">
                  Quét mã QR để chọn bài
                </span>
              </div>
              <div className="inline-flex p-4 bg-white rounded-xl">
                <QRCodeSVG value={remoteUrl} size={196} level="M" />
              </div>
              <div>
                <div className="text-xs text-slate-400">Mã phòng</div>
                <div
                  data-testid="tv-idle-room-code"
                  className="font-mono-num text-4xl font-bold tracking-widest text-amber-400 mt-1"
                >
                  {roomCode}
                </div>
              </div>
              <div className="text-xs text-slate-400 border-t border-white/10 pt-3 space-y-2.5">
                <div className="flex items-center justify-center gap-2">
                  <span>{connected ? 'Sẵn sàng kết nối' : 'Đang kết nối...'}</span>
                  <span aria-hidden="true">·</span>
                  <span data-testid="tv-remote-count" className="font-mono-num text-amber-300">
                    {remoteCount} điện thoại
                  </span>
                </div>

                {remotes.length > 0 && (
                  <div
                    data-testid="tv-connected-devices"
                    className="flex flex-wrap items-center justify-center gap-1.5 pt-1"
                  >
                    {remotes.map((remote) => {
                      const isTv = remote.deviceType?.toLowerCase().includes('tv');
                      const isPc = remote.deviceType?.toLowerCase().includes('pc');
                      const IconComp = isTv ? Tv : isPc ? Monitor : Smartphone;
                      return (
                        <div
                          key={remote.deviceId || remote.id}
                          data-testid="tv-connected-device-item"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#090A0F]/85 border border-white/12 text-[11px] text-slate-200 max-w-full"
                        >
                          <IconComp className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="font-medium text-white truncate max-w-[110px]">
                            {remote.name}
                          </span>
                          <span className="text-slate-400 truncate max-w-[120px]">
                            ({remote.deviceType || 'Điện thoại'})
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

          </div>
        )}

        {/* TV Playback Control Dock (Thanh điều khiển cạnh dưới cùng) */}
        <div
          className={`${
            shouldAutoHideToolbar ? 'fixed bottom-0 left-0 right-0 z-[10000]' : 'shrink-0 z-20'
          } h-16 px-4 sm:px-6 bg-[#0D0F17]/96 border-t border-white/[0.08] flex items-center justify-between gap-3 sm:gap-4 transition-all duration-300 ${
            isToolbarShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-full pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!currentSong}
              onClick={() => {
                handleUserInteract();
                sendMessage({ type: 'player:command', command: 'toggle' });
              }}
              className="tv-focusable inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {playbackState === 'playing' ? (
                <>
                  <Pause className="w-4 h-4" />
                  <span>Tạm dừng</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  <span>Phát</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!currentSong}
              onClick={() => commitSeek(displayedTime - 15)}
              className="tv-focusable inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-lg border border-white/10 bg-white/5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Tua lùi 15 giây"
              aria-label="Tua lùi 15 giây"
            >
              <Rewind className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">-15s</span>
            </button>

            <button
              type="button"
              disabled={!currentSong}
              onClick={() => commitSeek(displayedTime + 15)}
              className="tv-focusable inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-lg border border-white/10 bg-white/5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Tua tới 15 giây"
              aria-label="Tua tới 15 giây"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">+15s</span>
            </button>

            <button
              type="button"
              disabled={!currentSong}
              onClick={() => sendMessage({ type: 'player:command', command: 'replay' })}
              className="tv-focusable inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-white/5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Hát lại"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Hát lại</span>
            </button>

            <button
              type="button"
              disabled={!currentSong && queue.length === 0}
              onClick={() => sendMessage({ type: 'player:command', command: 'next' })}
              className="tv-focusable inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-white/5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Qua bài"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Qua bài</span>
            </button>
          </div>

          {/* Interactive Seek Slider */}
          <div className="hidden md:flex items-center gap-3 flex-1 max-w-md">
            <span className="font-mono-num text-xs text-slate-400 w-10 text-right shrink-0">
              {formatSeconds(displayedTime)}
            </span>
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
              aria-label="Thanh tua bài hát trên TV"
              className="tv-focusable flex-1 h-2 accent-amber-500 cursor-pointer disabled:opacity-35"
            />
            <span className="font-mono-num text-xs text-slate-400 w-10 shrink-0">
              {formatSeconds(duration)}
            </span>
          </div>

          {/* Queue on Toolbar, Audio & Fullscreen Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => sendMessage({ type: 'player:command', command: 'mute' })}
              className="tv-focusable p-2 rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 cursor-pointer"
              title={isMuted ? 'Bật tiếng' : 'Tắt tiếng'}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <input
              type="range"
              min={0}
              max={100}
              value={isMuted ? 0 : volume}
              onChange={(e) =>
                sendMessage({ type: 'player:command', command: 'volume', value: Number(e.target.value) })
              }
              className="hidden sm:block w-24 accent-amber-500 cursor-pointer"
              aria-label="Âm lượng TV"
            />

            <button
              type="button"
              onClick={() => setShowQueueDrawer((v) => !v)}
              className={`tv-focusable inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showQueueDrawer
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
              title="Hàng chờ bài hát"
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Hàng chờ</span>
              <span className="font-mono-num">({queue.length})</span>
            </button>

            <button
              type="button"
              onClick={toggleBrowserFullscreen}
              className={`tv-focusable inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isBrowserFullscreen
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
              title={isBrowserFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình trình duyệt'}
              aria-label={isBrowserFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            >
              {isBrowserFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span className="hidden lg:inline">
                {isBrowserFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
              </span>
            </button>
          </div>
        </div>
      </main>

      {/* Queue Drawer (Opens on demand from Toolbar without cluttering Video Player) */}
      <AnimatePresence>
        {showQueueDrawer && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-20 right-4 lg:right-6 z-[10010] w-[calc(100vw-2rem)] max-w-sm bg-[#131620] border border-white/12 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[65vh]"
          >
            <div className="p-4 border-b border-white/[0.08] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Hàng chờ bài hát ({queue.length})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Phòng <span className="font-mono-num text-amber-400">{roomCode}</span> · {remoteCount} remote
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQueueDrawer(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {remotes.length > 0 && (
              <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#090A0F]/50 flex flex-wrap gap-1.5">
                {remotes.map((remote) => (
                  <span
                    key={remote.deviceId || remote.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[11px] text-slate-300"
                  >
                    <Smartphone className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span className="font-medium text-white">{remote.name}</span>
                    <span className="text-slate-400">· {remote.deviceType}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {queue.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2">
                  <p className="text-sm text-slate-400">Hàng chờ đang trống.</p>
                  <p className="text-xs text-slate-500">
                    Quét mã QR bằng điện thoại để tìm và thêm bài hát.
                  </p>
                </div>
              ) : (
                queue.map((item, index) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-[#090A0F]/80 border border-white/[0.06]"
                  >
                    <span className="font-mono-num text-xs text-amber-400 w-5 text-center shrink-0">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-14 h-9 rounded-md object-cover bg-slate-800 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-white truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {item.requestedBy} · {item.duration}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => sendMessage({ type: 'queue:remove', itemId: item.id })}
                      className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                      title="Xóa khỏi hàng chờ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR Pairing Modal */}
      <AnimatePresence>
        {showQrModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10020] bg-black/82 flex items-center justify-center p-4"
            onClick={() => setShowQrModal(false)}
          >
            <div
              className="w-full max-w-md bg-[#131620] border border-white/12 rounded-2xl p-6 text-center space-y-5 relative"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="flex flex-col items-center gap-2">
                <img
                  src={LOGO_URL}
                  alt="HT Karaoke"
                  className="w-12 h-12 rounded-xl object-cover border border-white/15"
                />
                <h3 className="font-display text-xl font-bold text-white">Kết nối điện thoại làm Remote</h3>
                <p className="text-xs text-slate-400">
                  Quét mã QR bằng camera điện thoại để điều khiển và chọn bài
                </p>
              </div>
              <div className="inline-flex p-4 bg-white rounded-xl">
                <QRCodeSVG value={remoteUrl} size={210} level="M" />
              </div>
              <div>
                <div className="text-xs text-slate-400">Mã phòng hiện tại</div>
                <div className="font-mono-num text-4xl font-bold tracking-widest text-amber-400 mt-1">
                  {roomCode}
                </div>
              </div>
              {remotes.length > 0 && (
                <div className="text-left bg-[#090A0F]/70 border border-white/10 rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-medium text-slate-400">
                    Thiết bị đang kết nối ({remoteCount})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {remotes.map((remote) => (
                      <span
                        key={remote.deviceId || remote.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-slate-200"
                      >
                        <Smartphone className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="font-medium text-white">{remote.name}</span>
                        <span className="text-slate-400 text-[11px]">({remote.deviceType})</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(remoteUrl).then(() => {
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 2000);
                  });
                }}
                className="w-full py-2.5 px-3 rounded-xl border border-white/15 bg-white/5 text-white text-xs font-medium hover:bg-white/10 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copiedLink ? 'Đã sao chép đường dẫn Remote' : 'Sao chép đường dẫn Remote'}</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Top Celebration Banner Overlay (visible over both idle stage and active Video Player) */}
      <div
        data-testid="tv-banner-overlay"
        aria-live="polite"
        className="pointer-events-none fixed top-5 left-1/2 -translate-x-1/2 z-[10006] w-[calc(100vw-2rem)] max-w-3xl flex justify-center"
      >
        <AnimatePresence mode="popLayout">
          {activeBanner && (() => {
            const themeMeta = getBannerThemeMeta(activeBanner.theme);
            return (
              <motion.div
                key={activeBanner.id}
                data-testid="tv-banner-item"
                initial={{ opacity: 0, y: -20, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: 'easeOut' } }}
                exit={{ opacity: 0, y: -16, transition: { duration: 0.1 } }}
                className={`w-full rounded-2xl border bg-gradient-to-r ${themeMeta.containerClass} px-5 py-3.5 sm:px-7 sm:py-4 flex items-center gap-4`}
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-black/25 border border-white/25 flex items-center justify-center text-3xl sm:text-4xl leading-none shrink-0 shadow-inner">
                  {themeMeta.emoji}
                </div>
                <div className="min-w-0 flex-1">
                  <div className={`text-[11px] sm:text-xs font-semibold uppercase tracking-wider ${themeMeta.accentTextClass}`}>
                    {themeMeta.badge} · Từ {activeBanner.sender}
                  </div>
                  <div className="font-display text-lg sm:text-2xl lg:text-3xl font-bold text-white leading-snug drop-shadow-sm">
                    {activeBanner.text}
                  </div>
                </div>
              </motion.div>
            );
          })()}
        </AnimatePresence>
      </div>

      {/* Floating Stage Cheers Overlay (top-center pill + floating emojis/confetti over TV stage) */}
      <StageCheerBurst cheers={cheers} liteMode={isLowEndDevice} />
    </div>
  );
}
