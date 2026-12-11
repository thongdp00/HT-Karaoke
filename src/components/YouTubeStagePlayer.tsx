import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, SkipForward, Volume2 } from 'lucide-react';
import type { PlaybackStatus } from '../types/karaoke';

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted?: () => boolean;
  loadVideoById: (videoId: string) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getIframe?: () => HTMLIFrameElement;
  unloadModule?: (moduleName: string) => void;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          videoId: string;
          host?: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayer }) => void;
            onStateChange?: (e: { data: number; target: YTPlayer }) => void;
            onApiChange?: (e: { target: YTPlayer }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayer;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
    ytPlayer?: YTPlayer;
    unlockTvAudioAndPlay?: (player?: YTPlayer) => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeAPI(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

function applyIframePermissions(iframe: HTMLIFrameElement | null | undefined) {
  if (!iframe) return;
  iframe.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
  iframe.setAttribute('allowfullscreen', '');
}

function disableYouTubeCaptions(player: YTPlayer | null | undefined) {
  if (!player) return;
  try {
    player.unloadModule?.('captions');
    player.unloadModule?.('cc');
  } catch {
    // ignore if captions module is not loaded
  }
}

interface YouTubeStagePlayerProps {
  songId?: string;
  videoId: string;
  songTitle?: string;
  playbackState: PlaybackStatus;
  volume: number;
  isMuted: boolean;
  hasUserInteracted?: boolean;
  seekRequest: { seq: number; time: number } | null;
  replaySeq: number;
  onProgress: (currentTime: number, duration: number, status?: PlaybackStatus) => void;
  onEnded: () => void;
  onPlaybackError: (msg: string) => void;
  onResume?: () => void;
  onNext?: () => void;
  onUserInteract?: () => void;
}

export function YouTubeStagePlayer({
  songId,
  videoId,
  songTitle,
  playbackState,
  volume,
  isMuted,
  hasUserInteracted = false,
  seekRequest,
  replaySeq,
  onProgress,
  onEnded,
  onPlaybackError,
  onResume,
  onNext,
  onUserInteract,
}: YouTubeStagePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const readyRef = useRef(false);
  const lastSongIdRef = useRef<string>(songId || videoId);
  const lastVideoIdRef = useRef<string>('');
  const lastSeekSeqRef = useRef<number>(0);
  const lastReplaySeqRef = useRef<number>(replaySeq);
  const endedTriggeredRef = useRef<boolean>(false);
  const lastProgressEmitRef = useRef<number>(0);
  const endingResetTimerRef = useRef<number | null>(null);

  const initialInteracted =
    hasUserInteracted ||
    (typeof navigator !== 'undefined' && Boolean(navigator.userActivation?.hasBeenActive));
  const hasInteractedRef = useRef<boolean>(initialInteracted);
  const [needsInteraction, setNeedsInteraction] = useState<boolean>(false);
  const [isEndingCover, setIsEndingCover] = useState<boolean>(false);

  const playbackStateRef = useRef(playbackState);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const onProgressRef = useRef(onProgress);
  const onEndedRef = useRef(onEnded);
  const onPlaybackErrorRef = useRef(onPlaybackError);
  const onUserInteractRef = useRef(onUserInteract);

  playbackStateRef.current = playbackState;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  onProgressRef.current = onProgress;
  onEndedRef.current = onEnded;
  onPlaybackErrorRef.current = onPlaybackError;
  onUserInteractRef.current = onUserInteract;

  useEffect(() => {
    if (hasUserInteracted) {
      hasInteractedRef.current = true;
    }
  }, [hasUserInteracted]);

  const unlockTvAudioAndPlay = useCallback((playerOverride?: YTPlayer, forceUnmute = false) => {
    hasInteractedRef.current = true;
    setNeedsInteraction(false);
    onUserInteractRef.current?.();

    const target = playerOverride ?? playerRef.current ?? window.ytPlayer;
    if (!target || (!readyRef.current && !playerOverride)) return;

    try {
      const vol = Number.isFinite(volumeRef.current) ? volumeRef.current : 100;
      target.setVolume(vol);
      if (forceUnmute || !isMutedRef.current) {
        target.unMute();
      } else {
        target.mute();
      }
      if (playbackStateRef.current === 'playing' || forceUnmute) {
        target.playVideo();
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let progressInterval: number | null = null;
    let verifyTimer: number | null = null;

    loadYouTubeIframeAPI().then(() => {
      if (!mounted || !containerRef.current || !window.YT?.Player) return;

      const mountEl = document.createElement('div');
      mountEl.className = 'w-full h-full';
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(mountEl);

      lastVideoIdRef.current = videoId;
      lastSongIdRef.current = songId || videoId;

      const player = new window.YT.Player(mountEl, {
        videoId,
        host: 'https://www.youtube.com',
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          mute: hasInteractedRef.current ? 0 : 1,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          cc_load_policy: 0,
          disablekb: 1,
          fs: 0,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (!mounted) return;
            readyRef.current = true;
            applyIframePermissions(
              e.target.getIframe?.() ?? containerRef.current?.querySelector('iframe')
            );
            disableYouTubeCaptions(e.target);

            e.target.setVolume(volumeRef.current);

            if (isMutedRef.current) {
              e.target.mute();
            } else {
              // Attempt unmuted playback (succeeds immediately in Android TV WebView when mediaPlaybackRequiresUserGesture = false)
              e.target.unMute();
            }

            if (playbackStateRef.current === 'playing') {
              e.target.playVideo();
            }

            const verifyAutoplay = (attempt = 0) => {
              if (!mounted || playbackStateRef.current !== 'playing') return;
              try {
                const state = e.target.getPlayerState();
                const playerMuted =
                  typeof e.target.isMuted === 'function' ? e.target.isMuted() : false;

                if (state === 1 && (isMutedRef.current || !playerMuted)) {
                  hasInteractedRef.current = true;
                  setNeedsInteraction(false);
                  disableYouTubeCaptions(e.target);
                  return;
                }

                if (state === 3 && attempt < 2) {
                  verifyTimer = window.setTimeout(() => verifyAutoplay(attempt + 1), 800);
                  return;
                }

                // Browser blocked unmuted autoplay: fall back to muted autoplay so video runs immediately & show unlock prompt
                if (!hasInteractedRef.current) {
                  e.target.mute();
                  e.target.playVideo();
                  setNeedsInteraction(true);
                }
              } catch {
                // ignore
              }
            };

            verifyTimer = window.setTimeout(() => verifyAutoplay(0), 850);
          },
          onApiChange: (e) => {
            if (!mounted) return;
            disableYouTubeCaptions(e.target);
          },
          onStateChange: (e) => {
            if (!mounted) return;
            const endedState = window.YT?.PlayerState?.ENDED ?? 0;
            if (e.data === 1 || e.data === 3) {
              disableYouTubeCaptions(e.target);
            }
            if (e.data === 1) {
              if (!endedTriggeredRef.current) {
                if (endingResetTimerRef.current !== null) {
                  window.clearTimeout(endingResetTimerRef.current);
                  endingResetTimerRef.current = null;
                }
                setIsEndingCover(false);
              }
              if (hasInteractedRef.current) {
                setNeedsInteraction(false);
              }
            } else if (e.data === endedState) {
              if (!endedTriggeredRef.current) {
                endedTriggeredRef.current = true;
                setIsEndingCover(true);
                onEndedRef.current();
              }
            }
          },
          onError: (e) => {
            if (!mounted) return;
            const code = e.data;
            if (code === 101 || code === 150) {
              onPlaybackErrorRef.current(
                'Video này chủ kênh tắt nhúng ngoài YouTube. Đang tự chuyển hoặc chọn bản Karaoke khác.'
              );
            } else {
              onPlaybackErrorRef.current('Không thể phát video YouTube này.');
            }
          },
        },
      });

      applyIframePermissions(
        player.getIframe?.() ?? containerRef.current?.querySelector('iframe')
      );
      playerRef.current = player;
      window.ytPlayer = player;
      window.unlockTvAudioAndPlay = (p?: YTPlayer) => unlockTvAudioAndPlay(p, true);

      progressInterval = window.setInterval(() => {
        if (!readyRef.current || !playerRef.current) return;
        try {
          const cur = playerRef.current.getCurrentTime() || 0;
          const dur = playerRef.current.getDuration() || 0;
          const st = playerRef.current.getPlayerState();
          const mappedStatus: PlaybackStatus | undefined =
            st === 1 ? 'playing' : st === 2 ? 'paused' : undefined;

          // Intercept right before YouTube reveals its end-screen suggestion grid
          if (st === 1 && dur > 8 && cur >= dur - 1.2) {
            if (!endedTriggeredRef.current) {
              endedTriggeredRef.current = true;
              setIsEndingCover(true);
              onEndedRef.current();
            }
            return;
          }

          const now = Date.now();
          if (now - lastProgressEmitRef.current >= 950) {
            lastProgressEmitRef.current = now;
            onProgressRef.current(cur, dur, mappedStatus);
          }
        } catch {
          // ignore
        }
      }, 350);
    });

    return () => {
      mounted = false;
      readyRef.current = false;
      if (progressInterval !== null) window.clearInterval(progressInterval);
      if (verifyTimer !== null) window.clearTimeout(verifyTimer);
      if (endingResetTimerRef.current !== null) window.clearTimeout(endingResetTimerRef.current);
      if (window.ytPlayer === playerRef.current) {
        delete window.ytPlayer;
      }
      delete window.unlockTvAudioAndPlay;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
    };
  }, [unlockTvAudioAndPlay]);

  // Listen globally for any TV remote keydown or screen click/touch to unlock audio & play immediately
  useEffect(() => {
    const handleInteraction = () => {
      unlockTvAudioAndPlay();
    };

    window.addEventListener('keydown', handleInteraction, { capture: true, passive: true });
    window.addEventListener('click', handleInteraction, { capture: true });
    window.addEventListener('touchstart', handleInteraction, { capture: true, passive: true });

    return () => {
      window.removeEventListener('keydown', handleInteraction, { capture: true });
      window.removeEventListener('click', handleInteraction, { capture: true });
      window.removeEventListener('touchstart', handleInteraction, { capture: true });
    };
  }, [unlockTvAudioAndPlay]);

  // Load new video ID or restart when song changes without recreating player
  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    const nextSongKey = songId || videoId;
    const videoChanged = Boolean(videoId && videoId !== lastVideoIdRef.current);
    const songChanged = Boolean(nextSongKey && nextSongKey !== lastSongIdRef.current);

    if (videoChanged || songChanged) {
      lastVideoIdRef.current = videoId;
      lastSongIdRef.current = nextSongKey;
      lastSeekSeqRef.current = 0;
      endedTriggeredRef.current = false;
      if (endingResetTimerRef.current !== null) {
        window.clearTimeout(endingResetTimerRef.current);
      }
      endingResetTimerRef.current = window.setTimeout(() => {
        setIsEndingCover(false);
      }, 2200);

      if (videoChanged) {
        playerRef.current.loadVideoById(videoId);
      } else {
        playerRef.current.seekTo(0, true);
        playerRef.current.playVideo();
        setIsEndingCover(false);
      }

      disableYouTubeCaptions(playerRef.current);
      if (hasInteractedRef.current) {
        setNeedsInteraction(false);
        if (!isMutedRef.current) {
          playerRef.current.unMute();
        }
      } else {
        playerRef.current.mute();
      }
    }
  }, [songId, videoId]);

  // Sync play/pause
  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    try {
      const ytState = playerRef.current.getPlayerState();
      if (playbackState === 'playing' && ytState !== 1 && ytState !== 3) {
        playerRef.current.playVideo();
      } else if (playbackState === 'paused' && ytState === 1) {
        playerRef.current.pauseVideo();
      }
    } catch {
      // ignore
    }
  }, [playbackState]);

  // Sync volume & mute (keep muted until user interacts so browser autoplay is not interrupted)
  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    try {
      playerRef.current.setVolume(volume);
      if (isMuted || !hasInteractedRef.current) {
        playerRef.current.mute();
      } else {
        playerRef.current.unMute();
      }
    } catch {
      // ignore
    }
  }, [volume, isMuted]);

  // Handle seek request
  useEffect(() => {
    if (!seekRequest) {
      lastSeekSeqRef.current = 0;
      return;
    }
    if (!readyRef.current || !playerRef.current) return;
    if (seekRequest.seq !== lastSeekSeqRef.current) {
      lastSeekSeqRef.current = seekRequest.seq;
      endedTriggeredRef.current = false;
      setIsEndingCover(false);
      playerRef.current.seekTo(seekRequest.time, true);
      try {
        const dur = playerRef.current.getDuration() || 0;
        onProgressRef.current(seekRequest.time, dur);
      } catch {
        // ignore
      }
    }
  }, [seekRequest]);

  // Handle replay request
  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    if (replaySeq !== lastReplaySeqRef.current) {
      lastReplaySeqRef.current = replaySeq;
      endedTriggeredRef.current = false;
      setIsEndingCover(false);
      playerRef.current.seekTo(0, true);
      playerRef.current.playVideo();
    }
  }, [replaySeq]);

  const handleManualUnlock = () => {
    unlockTvAudioAndPlay(undefined, true);
  };

  return (
    <div className="relative w-full h-full bg-black overflow-hidden">
      {/* pointer-events-none prevents hover/click from exposing YouTube's title bar, Watch on YouTube, or Video khác */}
      <div
        ref={containerRef}
        className="absolute inset-0 w-full h-full pointer-events-none select-none [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:block [&>iframe]:border-0"
      />

      {/* Mask top-right share/watch-later corner & bottom-right YouTube logo watermark */}
      <div className="pointer-events-none absolute top-0 right-0 w-52 h-16 bg-gradient-to-bl from-black via-black/85 to-transparent z-10" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-44 h-14 bg-gradient-to-tl from-black via-black/95 to-transparent z-10" />

      {/* End-of-song transition curtain: completely blocks YouTube end-screen suggestion grid */}
      {isEndingCover && !needsInteraction && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090A0F] p-6 text-center space-y-2">
          <div className="text-sm font-medium text-amber-400">Đang chuyển bài hát...</div>
        </div>
      )}

      {/* Custom Pause Cover: completely hides YouTube's built-in "Video khác" paused shelf */}
      {playbackState === 'paused' && !isEndingCover && !needsInteraction && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090A0F]/88 backdrop-blur-md p-6 text-center space-y-5">
          <div className="text-xs font-medium text-amber-400">Đang tạm dừng</div>
          {songTitle && (
            <h3 className="font-display text-2xl lg:text-3xl font-bold text-white max-w-2xl line-clamp-2">
              {songTitle}
            </h3>
          )}
          <div className="flex items-center gap-3 pt-1">
            {onResume && (
              <button
                type="button"
                onClick={onResume}
                className="tv-focusable inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Tiếp tục phát</span>
              </button>
            )}
            {onNext && (
              <button
                type="button"
                onClick={onNext}
                className="tv-focusable inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-white/15 bg-white/5 text-white font-medium text-sm hover:bg-white/10 transition-colors cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
                <span>Qua bài</span>
              </button>
            )}
          </div>
        </div>
      )}

      {needsInteraction && (
        <div
          id="tv-audio-overlay"
          onClick={handleManualUnlock}
          className="tv-audio-overlay absolute inset-0 z-30 flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-6 cursor-pointer"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleManualUnlock();
            }}
            className="tv-focusable flex flex-col sm:flex-row items-center gap-3 px-7 py-4 rounded-xl bg-amber-500 text-slate-950 font-semibold text-base sm:text-lg shadow-2xl hover:bg-amber-400 transition-colors cursor-pointer text-center"
          >
            <Volume2 className="w-6 h-6 shrink-0" />
            <span>Nhấn để phát nhạc &amp; bật âm thanh TV (hoặc bấm phím Remote)</span>
          </button>
        </div>
      )}
    </div>
  );
}
