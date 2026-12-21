import type { BannerTheme, CheerEvent } from '../types/karaoke';

export interface CheerMeta {
  emoji: string;
  label: string;
  particleEmojis: string[];
  confetti: boolean;
}

export interface CheerEmojiParticle {
  id: string;
  emoji: string;
  startX: number;
  endX: number;
  startY: number;
  endY: number;
  rotateFrom: number;
  rotateTo: number;
  scale: number;
  delay: number;
}

export interface CheerConfettiPiece {
  id: string;
  color: string;
  startX: number;
  endX: number;
  startY: number;
  endY: number;
  rotate: number;
  width: number;
  height: number;
  delay: number;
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
  applause: {
    emoji: '👏',
    label: 'Vỗ Tay Rần Rần!',
    particleEmojis: ['👏', '👏', '✨', '👏', '👏', '🌟'],
    confetti: true,
  },
  cheer: {
    emoji: '🎉',
    label: 'Reo Hò Cuồng Nhiệt!',
    particleEmojis: ['🎉', '🎉', '🥳', '🎉', '🎉', '✨'],
    confetti: true,
  },
  laugh: {
    emoji: '😂',
    label: 'Cười Nghiêng Ngả!',
    particleEmojis: ['😂', '😂', '🤣', '😂', '😂', '😆'],
    confetti: false,
  },
  awesome: {
    emoji: '🌟',
    label: 'Quá Đỉnh Luôn!',
    particleEmojis: ['🌟', '🌟', '✨', '🌟', '🌟', '🤩'],
    confetti: true,
  },
  fire: {
    emoji: '🔥',
    label: 'Quá Cháy Sân Khấu!',
    particleEmojis: ['🔥', '🔥', '💥', '🔥', '🔥', '⚡'],
    confetti: true,
  },
  dj_horn: {
    emoji: '🎺',
    label: 'Còi Hơi DJ Quẩy Lên!',
    particleEmojis: ['🎺', '🎺', '🎶', '🎺', '🎺', '✨'],
    confetti: true,
  },
  heart: {
    emoji: '❤️',
    label: 'Thả Tim Ngập Tràn!',
    particleEmojis: ['❤️', '❤️', '💖', '❤️', '❤️', '💕'],
    confetti: false,
  },
  encore: {
    emoji: '🎤',
    label: 'Hát Thêm Bài Nữa!',
    particleEmojis: ['🎤', '🎤', '🎵', '🎤', '🎤', '🌟'],
    confetti: true,
  },
  whistle: {
    emoji: '😗',
    label: 'Huýt Sáo Cổ Vũ!',
    particleEmojis: ['🎶', '😗', '🎵', '✨', '💨', '🎶'],
    confetti: true,
  },
  drumroll: {
    emoji: '🥁',
    label: 'Trống Dồn Hồi Hộp!',
    particleEmojis: ['🥁', '🥁', '💥', '⚡', '🥁', '🎉'],
    confetti: true,
  },
  kiss: {
    emoji: '😘',
    label: 'Gửi Nụ Hôn Gió!',
    particleEmojis: ['😘', '💋', '💕', '💋', '💖', '😘'],
    confetti: false,
  },
};

const CONFETTI_COLORS = [
  '#F43F5E',
  '#F59E0B',
  '#06B6D4',
  '#10B981',
  '#EC4899',
  '#A855F7',
  '#FACC15',
];

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextRand(state: { s: number }): number {
  state.s = (Math.imul(state.s, 1664525) + 1013904223) >>> 0;
  return state.s / 4294967296;
}

export function generateCheerParticles(
  cheerId: string,
  kind: CheerEvent['kind']
): {
  emojis: CheerEmojiParticle[];
  confetti: CheerConfettiPiece[];
} {
  const meta = getCheerMeta(kind);
  const rng = { s: hashSeed(`${cheerId}:${kind}`) };

  const emojis: CheerEmojiParticle[] = Array.from({ length: 6 }).map((_, idx) => {
    const lane = -205 + idx * 82 + (nextRand(rng) * 28 - 14);
    const drift = (nextRand(rng) - 0.5) * 44;
    return {
      id: `${cheerId}_em_${idx}`,
      emoji: meta.particleEmojis[idx % meta.particleEmojis.length],
      startX: lane * 0.4,
      endX: lane + drift,
      startY: 10 + nextRand(rng) * 20,
      endY: 38 + nextRand(rng) * 76,
      rotateFrom: -22 + nextRand(rng) * 44,
      rotateTo: -26 + nextRand(rng) * 52,
      scale: 0.96 + nextRand(rng) * 0.3,
      delay: idx * 0.04,
    };
  });

  const confettiCount = meta.confetti ? 24 : 10;
  const confetti: CheerConfettiPiece[] = Array.from({ length: confettiCount }).map((_, idx) => {
    const angle = (idx / confettiCount) * Math.PI * 2 + nextRand(rng) * 0.35;
    const radius = 100 + nextRand(rng) * 190;
    return {
      id: `${cheerId}_cf_${idx}`,
      color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
      startX: (nextRand(rng) - 0.5) * 110,
      endX: Math.cos(angle) * radius,
      startY: 16 + nextRand(rng) * 22,
      endY: 18 + Math.abs(Math.sin(angle)) * radius * 0.58 + nextRand(rng) * 32,
      rotate: Math.round(nextRand(rng) * 540 - 270),
      width: meta.confetti ? 7 + Math.round(nextRand(rng) * 5) : 7,
      height: meta.confetti ? 11 + Math.round(nextRand(rng) * 7) : 7,
      delay: nextRand(rng) * 0.1,
    };
  });

  return { emojis, confetti };
}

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
      'from-amber-600 via-rose-600 to-fuchsia-700 border-amber-300/80 shadow-[0_8px_24px_rgba(0,0,0,0.5)]',
    accentTextClass: 'text-amber-100',
  },
  new_year: {
    emoji: '🧧',
    badge: 'Chúc mừng năm mới',
    containerClass:
      'from-red-700 via-rose-600 to-amber-600 border-yellow-300/85 shadow-[0_8px_24px_rgba(0,0,0,0.5)]',
    accentTextClass: 'text-yellow-200',
  },
  celebration: {
    emoji: '🥂',
    badge: 'Lời chúc sân khấu',
    containerClass:
      'from-amber-600 via-orange-600 to-amber-500 border-amber-200/80 shadow-[0_8px_24px_rgba(0,0,0,0.5)]',
    accentTextClass: 'text-amber-100',
  },
  love: {
    emoji: '💐',
    badge: 'Kỷ niệm ngọt ngào',
    containerClass:
      'from-pink-600 via-rose-600 to-purple-700 border-pink-200/80 shadow-[0_8px_24px_rgba(0,0,0,0.5)]',
    accentTextClass: 'text-pink-100',
  },
  custom: {
    emoji: '✨',
    badge: 'Thông điệp TV',
    containerClass:
      'from-indigo-600 via-violet-600 to-amber-600 border-amber-300/80 shadow-[0_8px_24px_rgba(0,0,0,0.5)]',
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
