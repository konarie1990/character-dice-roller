import { useState } from 'react';
import { ROSTER_SHEET_URL, type HeroConfig } from '../data/heroes';

interface HeroPortraitProps {
  hero: HeroConfig;
  className?: string;
}

/**
 * Displays a pixel-crisp portrait cropped directly from the user's
 * 5-panel character roster filmstrip (2720x1530, 16:9).
 */
export function HeroPortrait({ hero, className = 'w-11 h-11' }: HeroPortraitProps) {
  const [failed, setFailed] = useState(false);

  // Filmstrip aspect ratio is 2720 / 1530 = 1.7778.
  // Scaling image width to 560% of a 1:1 square makes its height 315% of the square,
  // cleanly isolating each character's head/shoulders inside its panel with zero borders.
  const zoomX = 5.6;
  const zoomY = zoomX / (2720 / 1530);
  const leftPct = (0.5 - hero.portraitCenterX * zoomX) * 100;
  const topPct = (0.5 - hero.portraitCenterY * zoomY) * 100;

  if (failed) {
    return (
      <div
        className={`relative overflow-hidden flex items-center justify-center font-display font-black text-lg text-white select-none ${className}`}
        style={{
          background: `linear-gradient(135deg, ${hero.accentHex}, ${hero.deepHex})`,
        }}
        aria-label={`${hero.name} portrait`}
      >
        {hero.name.slice(0, 1)}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-[#161B29] shrink-0 select-none ${className}`}
    >
      <img
        src={ROSTER_SHEET_URL}
        alt={`${hero.name} — ${hero.title}`}
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setFailed(true)}
        className="absolute max-w-none pointer-events-none"
        style={{
          width: `${zoomX * 100}%`,
          height: 'auto',
          left: `${leftPct}%`,
          top: `${topPct}%`,
          imageRendering: 'pixelated',
        }}
      />
    </div>
  );
}
