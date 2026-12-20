import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BannerEvent,
  CheerEvent,
  ClientMessage,
  ClientRole,
  RoomState,
  ServerMessage,
} from '../types/karaoke';
import { detectDeviceType, getOrCreateDeviceId } from '../utils/deviceIdentity';
import { computeReconnectDelayMs, enqueuePendingMessage } from '../utils/networkResilience';

interface UseRoomSocketOptions {
  roomCode: string;
  role: ClientRole;
  deviceName?: string;
  deviceId?: string;
  deviceType?: string;
  onCheer?: (c: CheerEvent) => void;
  onBanner?: (b: BannerEvent) => void;
}

const HEARTBEAT_INTERVAL_MS = 12000;
const HEARTBEAT_STALE_MS = 25000;

export function useRoomSocket({
  roomCode,
  role,
  deviceName,
  deviceId,
  deviceType,
  onCheer,
  onBanner,
}: UseRoomSocketOptions) {
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forceReconnectSeq, setForceReconnectSeq] = useState(0);

  const resolvedDeviceId = useMemo(() => deviceId || getOrCreateDeviceId(), [deviceId]);
  const resolvedDeviceType = useMemo(() => deviceType || detectDeviceType(), [deviceType]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const lastServerActivityAtRef = useRef<number>(Date.now());
  const pendingQueueRef = useRef<ClientMessage[]>([]);
  const activeRoomRef = useRef(roomCode);
  const onCheerRef = useRef(onCheer);
  const onBannerRef = useRef(onBanner);
  const deviceNameRef = useRef(deviceName);
  const lastJoinedDeviceNameRef = useRef(deviceName);

  activeRoomRef.current = roomCode;
  onCheerRef.current = onCheer;
  onBannerRef.current = onBanner;
  deviceNameRef.current = deviceName;

  const sendMessage = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(msg));
        return;
      } catch {
        // Fall through to queue on transient socket write failure
      }
    }
    if (activeRoomRef.current) {
      pendingQueueRef.current = enqueuePendingMessage(pendingQueueRef.current, msg);
    }
  }, []);

  useEffect(() => {
    // Clear stale state & queued commands whenever switching rooms or disconnecting
    pendingQueueRef.current = [];
    reconnectAttemptRef.current = 0;
    setRoomState((prev) => (prev && prev.roomCode === roomCode ? prev : null));
    setConnected(false);
    setError(null);

    if (!roomCode) {
      return;
    }

    let cancelled = false;

    const clearTimers = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (heartbeatTimerRef.current !== null) {
        window.clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
    };

    const connect = () => {
      if (cancelled) return;
      if (
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        lastServerActivityAtRef.current = Date.now();
        setConnected(true);
        setError(null);
        lastJoinedDeviceNameRef.current = deviceNameRef.current;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomCode,
            role,
            deviceName: deviceNameRef.current,
            deviceId: resolvedDeviceId,
            deviceType: resolvedDeviceType,
          } satisfies ClientMessage)
        );
        while (pendingQueueRef.current.length > 0) {
          const queued = pendingQueueRef.current.shift();
          if (queued) ws.send(JSON.stringify(queued));
        }

        if (heartbeatTimerRef.current !== null) {
          window.clearInterval(heartbeatTimerRef.current);
        }
        heartbeatTimerRef.current = window.setInterval(() => {
          if (cancelled || wsRef.current !== ws) return;
          if (ws.readyState !== WebSocket.OPEN) return;

          if (Date.now() - lastServerActivityAtRef.current > HEARTBEAT_STALE_MS) {
            // Half-open Wi-Fi zombie socket detected -> force close & immediate reconnect
            try {
              ws.close();
            } catch {
              // ignore
            }
            return;
          }

          try {
            ws.send(JSON.stringify({ type: 'ping', ts: Date.now() } satisfies ClientMessage));
          } catch {
            // ignore
          }
        }, HEARTBEAT_INTERVAL_MS);
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        lastServerActivityAtRef.current = Date.now();
        try {
          const msg = JSON.parse(event.data) as ServerMessage;
          if (msg.type === 'pong') {
            return;
          } else if (msg.type === 'room:state') {
            if (msg.state.roomCode === activeRoomRef.current) {
              setRoomState(msg.state);
            }
          } else if (msg.type === 'player:tick') {
            if (msg.roomCode === activeRoomRef.current) {
              setRoomState((prev) =>
                prev && prev.roomCode === msg.roomCode
                  ? {
                      ...prev,
                      currentTime: msg.currentTime,
                      duration: msg.duration || prev.duration,
                      playbackState: msg.playbackState ?? prev.playbackState,
                    }
                  : prev
              );
            }
          } else if (msg.type === 'stage:cheer') {
            onCheerRef.current?.(msg.cheer);
          } else if (msg.type === 'stage:banner') {
            onBannerRef.current?.(msg.banner);
          } else if (msg.type === 'error') {
            setError(msg.message);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (heartbeatTimerRef.current !== null) {
          window.clearInterval(heartbeatTimerRef.current);
          heartbeatTimerRef.current = null;
        }
        setConnected(false);
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (!cancelled) {
          const delay = computeReconnectDelayMs(reconnectAttemptRef.current++);
          reconnectTimerRef.current = window.setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        if (!cancelled) {
          setError('Mất kết nối tới phòng hát, đang kết nối lại...');
        }
      };
    };

    const handleNetworkOrResume = () => {
      if (cancelled || document.hidden) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        reconnectAttemptRef.current = 0;
        connect();
      } else if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'ping', ts: Date.now() } satisfies ClientMessage));
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('online', handleNetworkOrResume);
    document.addEventListener('visibilitychange', handleNetworkOrResume);

    connect();

    return () => {
      cancelled = true;
      clearTimers();
      window.removeEventListener('online', handleNetworkOrResume);
      document.removeEventListener('visibilitychange', handleNetworkOrResume);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [roomCode, role, resolvedDeviceId, resolvedDeviceType, forceReconnectSeq]);

  // Update device name on active socket without closing/reopening connection
  useEffect(() => {
    if (!roomCode || deviceName === lastJoinedDeviceNameRef.current) return;
    const timer = window.setTimeout(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        lastJoinedDeviceNameRef.current = deviceName;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomCode,
            role,
            deviceName,
            deviceId: resolvedDeviceId,
            deviceType: resolvedDeviceType,
          } satisfies ClientMessage)
        );
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [deviceName, roomCode, role, resolvedDeviceId, resolvedDeviceType]);

  const reconnectNow = useCallback(() => {
    reconnectAttemptRef.current = 0;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && activeRoomRef.current) {
      try {
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomCode: activeRoomRef.current,
            role,
            deviceName: deviceNameRef.current,
            deviceId: resolvedDeviceId,
            deviceType: resolvedDeviceType,
          } satisfies ClientMessage)
        );
        return;
      } catch {
        // Fall through to full reconnect
      }
    }
    setForceReconnectSeq((n) => n + 1);
  }, [role, resolvedDeviceId, resolvedDeviceType]);

  return {
    roomState,
    connected,
    error,
    sendMessage,
    reconnectNow,
    deviceId: resolvedDeviceId,
    deviceType: resolvedDeviceType,
  };
}
