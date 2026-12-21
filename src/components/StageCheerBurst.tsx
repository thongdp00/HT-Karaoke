import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { CheerEvent } from '../types/karaoke';
import { generateCheerParticles, getCheerMeta } from '../utils/cheers';

interface StageCheerBurstProps {
  cheers: CheerEvent[];
  liteMode?: boolean;
  isPlaying?: boolean;
  hasBanner?: boolean;
}

function CheerBurstItem({
  cheer,
  isLatest,
  liteMode = false,
  isPlaying = false,
}: {
  cheer: CheerEvent;
  isLatest: boolean;
  liteMode?: boolean;
  isPlaying?: boolean;
}) {
  const meta = getCheerMeta(cheer.kind);
  const particles = useMemo(() => {
    const generated = generateCheerParticles(cheer.id, cheer.kind);
    if (liteMode) {
      return {
        confetti: generated.confetti.slice(0, isPlaying ? 4 : 5),
        emojis: generated.emojis.slice(0, isPlaying ? 3 : 4),
      };
    }
    if (isPlaying) {
      return {
        confetti: generated.confetti.slice(0, 14),
        emojis: generated.emojis.slice(0, 4),
      };
    }
    return generated;
  }, [cheer.id, cheer.kind, liteMode, isPlaying]);

  const pillOpacity = isPlaying ? 0.85 : 0.96;
  const confettiOpacity = isPlaying ? 0.62 : 0.9;
  const emojiOpacity = isPlaying ? 0.72 : 0.95;
  const sizeScale = isPlaying ? 0.72 : 0.9;
  const verticalFactor = isPlaying ? 0.62 : 0.78;
  const spreadFactor = isPlaying ? 0.78 : 0.92;

  return (
    <div className="relative flex flex-col items-center justify-start w-full">
      {/* Compact top-center reaction pill tucked inside the upper safe-zone */}
      <motion.div
        data-testid="tv-cheer-item"
        initial={{ opacity: 0, y: -14, scale: 0.88 }}
        animate={{ opacity: pillOpacity, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -12, scale: 0.92 }}
        transition={
          liteMode
            ? { duration: 0.18, ease: 'easeOut' }
            : { type: 'spring', stiffness: 400, damping: 26 }
        }
        className={`relative z-10 rounded-full border border-amber-200/65 bg-gradient-to-r from-pink-600/90 via-rose-500/90 to-amber-500/90 flex items-center gap-2 whitespace-nowrap ${
          isPlaying ? 'px-3.5 py-1.5 sm:px-4 sm:py-1.5' : 'px-4 py-1.5 sm:px-5 sm:py-2'
        } ${
          liteMode
            ? 'shadow-md'
            : isPlaying
              ? 'shadow-[0_4px_14px_rgba(0,0,0,0.45)]'
              : 'shadow-[0_0_18px_rgba(244,63,94,0.45),0_8px_20px_rgba(0,0,0,0.5)]'
        }`}
      >
        <span className={isPlaying ? 'text-base sm:text-lg leading-none' : 'text-lg sm:text-xl leading-none'}>
          {meta.emoji}
        </span>
        <span
          className={`font-display font-bold tracking-tight text-white ${
            isPlaying ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
          }`}
        >
          {cheer.sender}: {meta.label}
        </span>
      </motion.div>

      {/* Bounded particle shower inside the upper 65% safe-zone (never reaches bottom lyrics) */}
      {isLatest && (
        <div
          data-testid="tv-cheer-particles"
          className="relative w-[520px] max-w-[88vw] h-40 sm:h-44 pt-1 flex items-start justify-center overflow-hidden"
        >
          {particles.confetti.map((piece) => (
            <motion.span
              key={piece.id}
              initial={{
                opacity: 0,
                x: piece.startX * spreadFactor,
                y: piece.startY * verticalFactor,
                scale: 0.4,
                rotate: 0,
              }}
              animate={{
                opacity: [0, confettiOpacity, confettiOpacity * 0.85, 0],
                x: [piece.startX * spreadFactor, piece.endX * spreadFactor],
                y: [
                  piece.startY * verticalFactor,
                  piece.endY * verticalFactor,
                  piece.endY * verticalFactor + (isPlaying ? 18 : 26),
                ],
                scale: [0.45, 1, 0.9, 0.75],
                rotate: [0, piece.rotate],
              }}
              transition={{
                duration: liteMode ? 2.0 : isPlaying ? 2.3 : 2.7,
                times: [0, 0.1, 0.76, 1],
                delay: piece.delay,
                ease: [0.16, 0.88, 0.32, 1],
              }}
              style={{
                backgroundColor: piece.color,
                width: `${Math.max(4, Math.round(piece.width * sizeScale))}px`,
                height: `${Math.max(5, Math.round(piece.height * sizeScale))}px`,
              }}
              className="absolute rounded-[2px] will-change-transform"
            />
          ))}

          {particles.emojis.map((item) => (
            <motion.span
              key={item.id}
              data-testid="tv-cheer-emoji"
              initial={{
                opacity: 0,
                x: item.startX * spreadFactor,
                y: item.startY * verticalFactor,
                scale: 0.35,
                rotate: item.rotateFrom,
              }}
              animate={{
                opacity: [0, emojiOpacity, emojiOpacity * 0.9, 0],
                x: [item.startX * spreadFactor, item.endX * spreadFactor],
                y: [
                  item.startY * verticalFactor,
                  item.endY * verticalFactor,
                  item.endY * verticalFactor - 8,
                ],
                scale: [
                  0.35,
                  item.scale * (isPlaying ? 0.88 : 1.0),
                  item.scale * (isPlaying ? 0.78 : 0.9),
                  item.scale * 0.68,
                ],
                rotate: [item.rotateFrom, item.rotateTo],
              }}
              transition={{
                duration: liteMode ? 2.2 : isPlaying ? 2.5 : 2.9,
                times: [0, 0.1, 0.78, 1],
                delay: item.delay,
                ease: [0.16, 0.92, 0.3, 1],
              }}
              className={`absolute leading-none select-none will-change-transform ${
                isPlaying ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
              } ${
                liteMode || isPlaying ? '' : 'drop-shadow-[0_4px_10px_rgba(251,191,36,0.28)]'
              }`}
            >
              {item.emoji}
            </motion.span>
          ))}
        </div>
      )}
    </div>
  );
}

export function StageCheerBurst({
  cheers,
  liteMode = false,
  isPlaying = false,
  hasBanner = false,
}: StageCheerBurstProps) {
  const visible = cheers.slice(-1);
  const latestId = visible.length > 0 ? visible[visible.length - 1].id : null;

  return (
    <div
      data-testid="tv-cheers-overlay"
      data-safe-zone="top-65"
      data-playing={isPlaying ? 'true' : 'false'}
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 top-0 bottom-[35%] z-[10005] flex flex-col items-center justify-start px-4 overflow-hidden transition-[padding] duration-200 ${
        hasBanner ? 'pt-[4.75rem] sm:pt-[5rem]' : 'pt-3 sm:pt-4'
      }`}
    >
      <AnimatePresence mode="popLayout">
        {visible.map((c) => (
          <CheerBurstItem
            key={c.id}
            cheer={c}
            isLatest={c.id === latestId}
            liteMode={liteMode}
            isPlaying={isPlaying}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}
