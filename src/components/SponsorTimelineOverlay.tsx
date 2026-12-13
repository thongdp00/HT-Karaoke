import type { SponsorBlockSegment } from '../types/karaoke';
import { computeTimelineMarkers } from '../utils/youtubeEmbedProxy';

interface SponsorTimelineOverlayProps {
  segments: SponsorBlockSegment[];
  duration: number;
  enabled?: boolean;
}

export function SponsorTimelineOverlay({
  segments,
  duration,
  enabled = true,
}: SponsorTimelineOverlayProps) {
  const markers = computeTimelineMarkers(segments, duration);
  if (!enabled || markers.length === 0) return null;

  return (
    <div
      data-testid="sponsorblock-timeline-bar"
      aria-label="Đoạn SponsorBlock trên thanh thời gian"
      className="pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-1.5 rounded-full overflow-hidden z-30"
    >
      {markers.map((marker) => (
        <span
          key={marker.uuid}
          data-testid="sponsorblock-marker"
          data-category={marker.category}
          title={`${marker.label}`}
          style={{
            left: `${marker.leftPct}%`,
            width: `${marker.widthPct}%`,
            backgroundColor: marker.color,
          }}
          className="absolute top-0 bottom-0 rounded-full opacity-90 shadow-[0_0_6px_rgba(0,0,0,0.45)]"
        />
      ))}
    </div>
  );
}
