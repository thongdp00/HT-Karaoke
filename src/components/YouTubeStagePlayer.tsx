import { useCallback, useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import type { PlaybackStatus, SponsorBlockSegment } from '../types/karaoke';
import { findActiveSponsorSegment } from '../utils/youtubeEmbedProxy';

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

let ytApiPromise: Promise<boolean> | null = null;

function loadYouTubeIframeAPI(): Promise<boolean> {
  if (window.YT?.Player) return Promise.resolve(false);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    const prevCallback = window.onYouTubeIframeAPIReady;

    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(false);
    };

    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      finish();
    };

    const ytSrc = 'https://www.youtube.com/iframe_api';
    const existing = document.querySelector(`script[src="${ytSrc}"]`);
    if (!existing) {
      const script = document.createElement('script');
      script.src = ytSrc;
      script.async = true;
      script.onerror = () => finish();
      document.head.appendChild(script);
    }

    window.setTimeout(() => {
      if (window.YT?.Player) {
        finish();
      }
    }, 3000);
  });

  return ytApiPromise;
}

export function preloadYouTubeIframeAPI(): void {
  if (typeof window === 'undefined') return;
  void loadYouTubeIframeAPI();
}

function applyIframePermissions(iframe: HTMLIFrameElement | null | undefined) {
  if (!iframe) return;
  iframe.removeAttribute('allowfullscreen');
  iframe.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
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
  isLowEndDevice?: boolean;
  seekRequest: { seq: number; time: number } | null;
  replaySeq: number;
  sponsorSegments?: SponsorBlockSegment[];
  sponsorBlockEnabled?: boolean;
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
  isLowEndDevice = false,
  seekRequest,
  replaySeq,
  sponsorSegments = [],
  sponsorBlockEnabled = true,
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
  const latestVideoIdRef = useRef<string>(videoId);
  const latestSongIdRef = useRef<string>(songId || videoId);
  const lastSeekSeqRef = useRef<number>(0);
  const lastReplaySeqRef = useRef<number>(replaySeq);
  const endedTriggeredRef = useRef<boolean>(false);
  const skippedSponsorIdsRef = useRef<Set<string>>(new Set());
  const lastProgressEmitRef = useRef<number>(0);
  const stuckPlayTicksRef = useRef<number>(0);
  const endingResetTimerRef = useRef<number | null>(null);
  const switchTimerRef = useRef<number | null>(null);
  const lastLoadAtRef = useRef<number>(0);

  const initialInteracted =
    hasUserInteracted ||
    (typeof navigator !== 'undefined' && Boolean(navigator.userActivation?.hasBeenActive));
  const hasInteractedRef = useRef<boolean>(initialInteracted);
  const policyMutedRef = useRef<boolean>(false);
  const [isEndingCover, setIsEndingCover] = useState<boolean>(false);

  const playbackStateRef = useRef(playbackState);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const isLowEndDeviceRef = useRef(isLowEndDevice);
  const sponsorSegmentsRef = useRef<SponsorBlockSegment[]>(sponsorSegments);
  const sponsorBlockEnabledRef = useRef<boolean>(sponsorBlockEnabled);
  const onProgressRef = useRef(onProgress);
  const onEndedRef = useRef(onEnded);
  const onPlaybackErrorRef = useRef(onPlaybackError);
  const onUserInteractRef = useRef(onUserInteract);

  latestVideoIdRef.current = videoId;
  latestSongIdRef.current = songId || videoId;
  playbackStateRef.current = playbackState;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  isLowEndDeviceRef.current = isLowEndDevice;
  sponsorSegmentsRef.current = sponsorSegments;
  sponsorBlockEnabledRef.current = sponsorBlockEnabled;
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
    policyMutedRef.current = false;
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

    loadYouTubeIframeAPI().then((usingCleanHost) => {
      if (!mounted || !containerRef.current || !window.YT?.Player) return;

      const mountEl = document.createElement('div');
      mountEl.className = 'w-full h-full';
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(mountEl);

      const initialVid = latestVideoIdRef.current;
      lastVideoIdRef.current = initialVid;
      lastSongIdRef.current = latestSongIdRef.current;

      const player = new window.YT.Player(mountEl, {
        videoId: initialVid,
        host: usingCleanHost ? window.location.origin : 'https://www.youtube.com',
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          mute: hasInteractedRef.current && !isMutedRef.current ? 0 : 1,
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
            stuckPlayTicksRef.current = 0;
            applyIframePermissions(
              e.target.getIframe?.() ?? containerRef.current?.querySelector('iframe')
            );
            disableYouTubeCaptions(e.target);

            e.target.setVolume(volumeRef.current);

            const canPlayUnmuted = hasInteractedRef.current && !isMutedRef.current;
            if (canPlayUnmuted) {
              policyMutedRef.current = false;
              e.target.unMute();
            } else {
              policyMutedRef.current = !isMutedRef.current;
              e.target.mute();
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

                if (state === 1) {
                  if (isMutedRef.current || !playerMuted) {
                    hasInteractedRef.current = true;
                    policyMutedRef.current = false;
                  }
                  disableYouTubeCaptions(e.target);
                  return;
                }

                if (state === 3 && attempt < 2) {
                  verifyTimer = window.setTimeout(() => verifyAutoplay(attempt + 1), 350);
                  return;
                }

                // Fallback cleanly to muted playback without showing any overlay if autoplay policy blocked unmuted playback
                if (!isMutedRef.current) {
                  policyMutedRef.current = true;
                  e.target.mute();
                }
                e.target.playVideo();
              } catch {
                // ignore
              }
            };

            verifyTimer = window.setTimeout(() => verifyAutoplay(0), 220);
          },
          onApiChange: (e) => {
            if (!mounted) return;
            disableYouTubeCaptions(e.target);
          },
          onStateChange: (e) => {
            if (!mounted) return;
            const endedState = window.YT?.PlayerState?.ENDED ?? 0;
            if (e.data === 1 || e.data === 3 || e.data === 5) {
              if (e.data === 1 || e.data === 3) {
                stuckPlayTicksRef.current = 0;
                disableYouTubeCaptions(e.target);
              }
              if (!endedTriggeredRef.current) {
                if (endingResetTimerRef.current !== null) {
                  window.clearTimeout(endingResetTimerRef.current);
                  endingResetTimerRef.current = null;
                }
                setIsEndingCover(false);
              }
            }
            if ((e.data === 2 || e.data === 5) && playbackStateRef.current === 'playing' && !endedTriggeredRef.current) {
              if (!hasInteractedRef.current && !isMutedRef.current) {
                policyMutedRef.current = true;
                e.target.mute();
                e.target.playVideo();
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

      const pollMs = isLowEndDeviceRef.current ? 400 : 250;
      progressInterval = window.setInterval(() => {
        if (!readyRef.current || !playerRef.current) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        try {
          const cur = playerRef.current.getCurrentTime() || 0;
          const dur = playerRef.current.getDuration() || 0;
          const st = playerRef.current.getPlayerState();
          const mappedStatus: PlaybackStatus | undefined =
            st === 1 ? 'playing' : st === 2 ? 'paused' : undefined;

          if (playbackStateRef.current === 'playing' && !endedTriggeredRef.current && (st === -1 || st === 2 || st === 5)) {
            stuckPlayTicksRef.current += 1;
            if (stuckPlayTicksRef.current === 1) {
              playerRef.current.playVideo();
            } else if (stuckPlayTicksRef.current >= 2) {
              stuckPlayTicksRef.current = 0;
              if (!isMutedRef.current) {
                policyMutedRef.current = true;
                playerRef.current.mute();
              }
              playerRef.current.playVideo();
            }
          } else {
            stuckPlayTicksRef.current = 0;
          }

          // Skip SponsorBlock outro/sponsor segments cleanly (prevents YouTube creator end-screen cards in outro)
          if (st === 1 && dur > 8 && sponsorBlockEnabledRef.current && sponsorSegmentsRef.current.length > 0) {
            const activeSeg = findActiveSponsorSegment(
              sponsorSegmentsRef.current,
              cur,
              skippedSponsorIdsRef.current
            );
            if (activeSeg) {
              skippedSponsorIdsRef.current.add(activeSeg.UUID);
              if (activeSeg.category === 'outro' && activeSeg.segment[1] >= dur - 8) {
                if (!endedTriggeredRef.current) {
                  endedTriggeredRef.current = true;
                  setIsEndingCover(true);
                  onEndedRef.current();
                }
                return;
              }
              const targetSec = Math.min(Math.max(0, dur - 2.5), activeSeg.segment[1] + 0.1);
              if (targetSec > cur + 0.5) {
                playerRef.current.seekTo(targetSec, true);
                return;
              }
            }
          }

          // Intercept before YouTube reveals its end-screen suggestion grid
          if (st === 1 && dur > 8 && cur >= dur - 2.2) {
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
      }, pollMs);
    });

    return () => {
      mounted = false;
      readyRef.current = false;
      if (progressInterval !== null) window.clearInterval(progressInterval);
      if (verifyTimer !== null) window.clearTimeout(verifyTimer);
      if (endingResetTimerRef.current !== null) window.clearTimeout(endingResetTimerRef.current);
      if (switchTimerRef.current !== null) window.clearTimeout(switchTimerRef.current);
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
  // Coalesces rapid consecutive channel/song hops within 160ms so the iframe bridge never stalls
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
      skippedSponsorIdsRef.current.clear();
      setIsEndingCover(false);

      if (endingResetTimerRef.current !== null) {
        window.clearTimeout(endingResetTimerRef.current);
      }
      endingResetTimerRef.current = window.setTimeout(() => {
        setIsEndingCover(false);
      }, 1200);

      const applySwitch = (targetVid: string, isVideoChange: boolean) => {
        if (!readyRef.current || !playerRef.current) return;
        lastLoadAtRef.current = Date.now();
        if (isVideoChange) {
          playerRef.current.loadVideoById(targetVid);
        } else {
          playerRef.current.seekTo(0, true);
          playerRef.current.playVideo();
        }
        disableYouTubeCaptions(playerRef.current);
        if (isMutedRef.current || policyMutedRef.current) {
          playerRef.current.mute();
        } else {
          playerRef.current.unMute();
        }
      };

      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current);
        switchTimerRef.current = null;
      }

      if (videoChanged && Date.now() - lastLoadAtRef.current < 160) {
        switchTimerRef.current = window.setTimeout(() => {
          switchTimerRef.current = null;
          applySwitch(latestVideoIdRef.current, true);
        }, 140);
      } else {
        applySwitch(videoId, videoChanged);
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

  // Sync volume & mute
  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    try {
      playerRef.current.setVolume(volume);
      if (isMuted || policyMutedRef.current) {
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
      skippedSponsorIdsRef.current.clear();
      setIsEndingCover(false);
      playerRef.current.seekTo(0, true);
      playerRef.current.playVideo();
    }
  }, [replaySeq]);

  return (
    <div className="relative w-full h-full bg-black overflow-hidden">
      {/* pointer-events-none prevents hover/click from exposing YouTube's title bar, Watch on YouTube, or Video khác */}
      <div
        ref={containerRef}
        className="absolute inset-0 w-full h-full pointer-events-none select-none [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:block [&>iframe]:border-0"
      />

      {/* End-of-song pure black transition curtain: blocks YouTube end-screen suggestion grid */}
      {isEndingCover && (
        <div
          data-testid="player-end-curtain"
          className="absolute inset-0 z-20 bg-black"
        />
      )}

      {/* Minimal Pause Cover: hides YouTube's built-in "Video khác" paused shelf without showing extra text */}
      {playbackState === 'paused' && !isEndingCover && (
        <div
          onClick={onResume}
          className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 cursor-pointer"
        >
          {onResume && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onResume();
              }}
              aria-label="Tiếp tục phát"
              className="tv-focusable inline-flex items-center justify-center w-16 h-16 rounded-full bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer shadow-2xl"
            >
              <Play className="w-7 h-7 fill-current ml-0.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
