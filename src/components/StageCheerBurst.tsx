import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { CheerEvent } from '../types/karaoke';
import { generateCheerParticles, getCheerMeta } from '../utils/cheers';

interface StageCheerBurstProps {
  cheers: CheerEvent[];
}

function CheerBurstItem({ cheer, isLatest }: { cheer: CheerEvent; isLatest: boolean }) {
  const meta = getCheerMeta(cheer.kind);
  const particles = useMemo(
    () => generateCheerParticles(cheer.id, cheer.kind),
    [cheer.id, cheer.kind]
  );

  return (
    <div className="relative flex flex-col items-center justify-center">
      {/* Top-center glowing reaction pill matching stage video aesthetic */}
      <motion.div
        data-testid="tv-cheer-item"
        initial={{ opacity: 0, y: -18, scale: 0.82 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -16, scale: 0.9 }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        className="relative z-10 rounded-full border-2 border-amber-200/80 bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500 px-6 py-2.5 shadow-[0_0_28px_rgba(244,63,94,0.72),0_10px_28px_rgba(0,0,0,0.6)] flex items-center gap-2.5 whitespace-nowrap"
      >
        <span className="text-xl sm:text-2xl leading-none drop-shadow-sm">{meta.emoji}</span>
        <span className="font-display text-base sm:text-xl font-bold tracking-tight text-white drop-shadow-sm">
          {cheer.sender}: {meta.label}
        </span>
      </motion.div>

      {/* Center-stage emoji burst & confetti shower directly below the pill */}
      {isLatest && (
        <div
          data-testid="tv-cheer-particles"
          className="relative w-[620px] max-w-[92vw] h-56 pt-2 flex items-start justify-center overflow-visible"
        >
          {particles.confetti.map((piece) => (
            <motion.span
              key={piece.id}
              initial={{ opacity: 0, x: piece.startX, y: piece.startY, scale: 0.4, rotate: 0 }}
              animate={{
                opacity: [0, 1, 1, 0],
                x: [piece.startX, piece.endX],
                y: [piece.startY, piece.endY, piece.endY + 45],
                scale: [0.5, 1.15, 1, 0.85],
                rotate: [0, piece.rotate],
              }}
              transition={{
                duration: 3.1,
                times: [0, 0.08, 0.78, 1],
                delay: piece.delay,
                ease: [0.16, 0.88, 0.32, 1],
              }}
              style={{
                backgroundColor: piece.color,
                width: `${piece.width}px`,
                height: `${piece.height}px`,
              }}
              className="absolute rounded-sm shadow-sm"
            />
          ))}

          {particles.emojis.map((item) => (
            <motion.span
              key={item.id}
              data-testid="tv-cheer-emoji"
              initial={{
                opacity: 0,
                x: item.startX,
                y: item.startY,
                scale: 0.35,
                rotate: item.rotateFrom,
              }}
              animate={{
                opacity: [0, 1, 1, 0],
                x: [item.startX, item.endX],
                y: [item.startY, item.endY, item.endY - 10],
                scale: [0.35, item.scale * 1.18, item.scale, item.scale * 0.92],
                rotate: [item.rotateFrom, item.rotateTo],
              }}
              transition={{
                duration: 3.3,
                times: [0, 0.08, 0.8, 1],
                delay: item.delay,
                ease: [0.16, 0.92, 0.3, 1],
              }}
              className="absolute text-5xl sm:text-6xl leading-none select-none drop-shadow-[0_6px_18px_rgba(251,191,36,0.4)]"
            >
              {item.emoji}
            </motion.span>
          ))}
        </div>
      )}
    </div>
  );
}

export function StageCheerBurst({ cheers }: StageCheerBurstProps) {
  const visible = cheers.slice(-1);
  const latestId = visible.length > 0 ? visible[visible.length - 1].id : null;

  return (
    <div
      data-testid="tv-cheers-overlay"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[20%] z-[10005] flex flex-col items-center justify-start overflow-visible"
    >
      <AnimatePresence mode="popLayout">
        {visible.map((c) => (
          <CheerBurstItem key={c.id} cheer={c} isLatest={c.id === latestId} />
        ))}
      </AnimatePresence>
    </div>
  );
}
