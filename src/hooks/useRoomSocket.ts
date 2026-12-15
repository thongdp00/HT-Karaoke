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

interface UseRoomSocketOptions {
  roomCode: string;
  role: ClientRole;
  deviceName?: string;
  deviceId?: string;
  deviceType?: string;
  onCheer?: (c: CheerEvent) => void;
  onBanner?: (b: BannerEvent) => void;
}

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

  const resolvedDeviceId = useMemo(() => deviceId || getOrCreateDeviceId(), [deviceId]);
  const resolvedDeviceType = useMemo(() => deviceType || detectDeviceType(), [deviceType]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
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
      ws.send(JSON.stringify(msg));
    } else if (activeRoomRef.current) {
      pendingQueueRef.current.push(msg);
    }
  }, []);

  useEffect(() => {
    // Clear stale state & queued commands whenever switching rooms or disconnecting
    pendingQueueRef.current = [];
    setRoomState((prev) => (prev && prev.roomCode === roomCode ? prev : null));
    setConnected(false);
    setError(null);

    if (!roomCode) {
      return;
    }

    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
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
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data) as ServerMessage;
          if (msg.type === 'room:state') {
            if (msg.state.roomCode === activeRoomRef.current) {
              setRoomState(msg.state);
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
        setConnected(false);
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (!cancelled) {
          reconnectTimerRef.current = window.setTimeout(connect, 1500);
        }
      };

      ws.onerror = () => {
        if (!cancelled) {
          setError('Mất kết nối tới phòng hát, đang kết nối lại...');
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [roomCode, role, resolvedDeviceId, resolvedDeviceType]);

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

  return {
    roomState,
    connected,
    error,
    sendMessage,
    deviceId: resolvedDeviceId,
    deviceType: resolvedDeviceType,
  };
}
