'use client';

import { useEffect, useRef } from 'react';
import { createChalkboard, type QuoteBox } from './engine';
import { centerpiece, equations } from './equations.generated';

// Multiplied over the board: black stays black, chalk picks up speckle. Rasterised once, then tiled.
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'>" +
    "<filter id='g' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>" +
    "<feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='2' stitchTiles='stitch'/>" +
    "<feColorMatrix values='1.8 0 0 0 0  1.8 0 0 0 0  1.8 0 0 0 0  0 0 0 0 1'/>" +
    '</filter>' +
    "<rect width='200' height='200' filter='url(#g)'/>" +
    '</svg>',
)}")`;

// The equations are picked at random in the browser, so they can't be named here.
const LABEL = `“${centerpiece.map((line) => line.name).join(' ')}” Equations are written in chalk and change every minute.`;

type Props = {
  className?: string;
  /** Clears the board below the quote and holds it still. */
  aiMode?: boolean;
  /** The circled quote's box, on first layout and whenever it changes. */
  onQuoteLayout?: (box: QuoteBox) => void;
};

export default function Chalkboard({ className, aiMode = false, onQuoteLayout }: Props) {
  const boardRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ReturnType<typeof createChalkboard>>(null);
  // Held in a ref, so a new callback doesn't restart the board.
  const layoutRef = useRef(onQuoteLayout);

  useEffect(() => {
    layoutRef.current = onQuoteLayout;
  }, [onQuoteLayout]);

  useEffect(() => {
    if (!boardRef.current) return;
    const engine = createChalkboard(boardRef.current, equations, centerpiece, {
      onQuoteLayout: (box) => layoutRef.current?.(box),
    });
    engineRef.current = engine;
    return engine.destroy;
  }, []);

  // After the effect above, so that the engine exists.
  useEffect(() => {
    engineRef.current?.setAiMode(aiMode);
  }, [aiMode]);

  // No position class on the root, so the parent's `absolute inset-0` always wins.
  return (
    <div className={`h-full w-full overflow-hidden bg-black ${className ?? ''}`}>
      <div className="relative isolate h-full w-full bg-black">
        <div
          ref={boardRef}
          aria-hidden="true"
          data-ai-mode={aiMode}
          className="absolute inset-0 select-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 mix-blend-multiply"
          style={{ backgroundImage: GRAIN }}
        />
      </div>
      <p className="sr-only">{LABEL}</p>
    </div>
  );
}
