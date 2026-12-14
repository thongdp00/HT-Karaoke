import type { CheerEvent } from '../types/karaoke';

export interface CheerMeta {
  emoji: string;
  label: string;
}

export const CHEER_DISPLAY: Record<CheerEvent['kind'], CheerMeta> = {
  applause: { emoji: '👏', label: 'Vỗ tay' },
  cheer: { emoji: '📣', label: 'Cổ vũ' },
  laugh: { emoji: '😂', label: 'Haha!' },
  awesome: { emoji: '🌟', label: 'Quá đỉnh!' },
  fire: { emoji: '🔥', label: 'Quá cháy!' },
  dj_horn: { emoji: '📯', label: 'Còi DJ!' },
  heart: { emoji: '❤️', label: 'Tuyệt vời!' },
  encore: { emoji: '🎤', label: 'Hát thêm bài nữa!' },
};

export const VALID_CHEER_KINDS = Object.keys(CHEER_DISPLAY) as CheerEvent['kind'][];

export function isValidCheerKind(kind: unknown): kind is CheerEvent['kind'] {
  return typeof kind === 'string' && kind in CHEER_DISPLAY;
}

export function getCheerMeta(kind: CheerEvent['kind']): CheerMeta {
  return CHEER_DISPLAY[kind] || CHEER_DISPLAY.applause;
}

export function appendCheerEvent(
  prev: CheerEvent[],
  incoming: CheerEvent,
  maxVisible = 6
): CheerEvent[] {
  const deduped = prev.filter((item) => item.id !== incoming.id);
  const next = [...deduped, incoming];
  return next.length > maxVisible ? next.slice(next.length - maxVisible) : next;
}

export function removeCheerEvent(prev: CheerEvent[], id: string): CheerEvent[] {
  return prev.filter((item) => item.id !== id);
}
