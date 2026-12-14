import type { BannerTheme, CheerEvent } from '../types/karaoke';

export interface CheerMeta {
  emoji: string;
  label: string;
}

export interface BannerPreset {
  id: string;
  theme: BannerTheme;
  emoji: string;
  text: string;
}

export interface BannerThemeMeta {
  emoji: string;
  badge: string;
  containerClass: string;
  accentTextClass: string;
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

export const BANNER_PRESETS: BannerPreset[] = [
  {
    id: 'birthday',
    theme: 'birthday',
    emoji: '🎂',
    text: 'Chúc mừng sinh nhật vui vẻ',
  },
  {
    id: 'new_year',
    theme: 'new_year',
    emoji: '🧧',
    text: 'Chúc mừng năm mới, an khang thịnh vượng',
  },
  {
    id: 'party',
    theme: 'celebration',
    emoji: '🥂',
    text: 'Chúc buổi tiệc vui vẻ, hết mình cùng HT Karaoke!',
  },
  {
    id: 'love',
    theme: 'love',
    emoji: '💐',
    text: 'Chúc mừng kỷ niệm thật hạnh phúc & trọn vẹn!',
  },
  {
    id: 'welcome',
    theme: 'celebration',
    emoji: '🎤',
    text: 'Chào mừng quý khách! Mời cùng lên sân khấu hát nhé!',
  },
];

const BANNER_THEME_META: Record<BannerTheme, BannerThemeMeta> = {
  birthday: {
    emoji: '🎂',
    badge: 'Sinh nhật vui vẻ',
    containerClass:
      'from-amber-600 via-rose-600 to-fuchsia-700 border-amber-300/80 shadow-[0_14px_42px_rgba(0,0,0,0.65)]',
    accentTextClass: 'text-amber-100',
  },
  new_year: {
    emoji: '🧧',
    badge: 'Chúc mừng năm mới',
    containerClass:
      'from-red-700 via-rose-600 to-amber-600 border-yellow-300/85 shadow-[0_14px_42px_rgba(0,0,0,0.65)]',
    accentTextClass: 'text-yellow-200',
  },
  celebration: {
    emoji: '🥂',
    badge: 'Lời chúc sân khấu',
    containerClass:
      'from-amber-600 via-orange-600 to-amber-500 border-amber-200/80 shadow-[0_14px_42px_rgba(0,0,0,0.65)]',
    accentTextClass: 'text-amber-100',
  },
  love: {
    emoji: '💐',
    badge: 'Kỷ niệm ngọt ngào',
    containerClass:
      'from-pink-600 via-rose-600 to-purple-700 border-pink-200/80 shadow-[0_14px_42px_rgba(0,0,0,0.65)]',
    accentTextClass: 'text-pink-100',
  },
  custom: {
    emoji: '✨',
    badge: 'Thông điệp TV',
    containerClass:
      'from-indigo-600 via-violet-600 to-amber-600 border-amber-300/80 shadow-[0_14px_42px_rgba(0,0,0,0.65)]',
    accentTextClass: 'text-amber-100',
  },
};

export const VALID_CHEER_KINDS = Object.keys(CHEER_DISPLAY) as CheerEvent['kind'][];

export function isValidCheerKind(kind: unknown): kind is CheerEvent['kind'] {
  return typeof kind === 'string' && kind in CHEER_DISPLAY;
}

export function isValidBannerTheme(theme: unknown): theme is BannerTheme {
  return typeof theme === 'string' && theme in BANNER_THEME_META;
}

export function sanitizeBannerText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 120);
}

export function getCheerMeta(kind: CheerEvent['kind']): CheerMeta {
  return CHEER_DISPLAY[kind] || CHEER_DISPLAY.applause;
}

export function getBannerThemeMeta(theme: BannerTheme): BannerThemeMeta {
  return BANNER_THEME_META[theme] || BANNER_THEME_META.custom;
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
