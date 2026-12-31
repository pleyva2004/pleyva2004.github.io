'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import ChatInterface from './ChatInterface';

/** Heights in px; `boardTop` is relative to the hero section. */
export interface HeroFrame {
  height: number;
  boardTop: number;
  boardHeight: number;
}

interface AiModePanelProps {
  frame: HeroFrame;
  /** Bottom of the circle around the quote, relative to the board. */
  quoteBottom: number | null;
  onClose: () => void;
}

// Small because the chat adds its own space: a faded strip above messages, a margin above chips
const QUOTE_GAP = 8;
// Room for the chips, the input, the bottom padding and a little conversation
const MIN_HEIGHT = 220;

export default function AiModePanel({ frame, quoteBottom, onClose }: AiModePanelProps) {
  const reduceMotion = useReducedMotion();
  const anchorRef = useRef<HTMLDivElement>(null);
  // Visible band of the hero while the on-screen keyboard is up, otherwise null
  const [keyboard, setKeyboard] = useState<{ top: number; bottom: number } | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    const section = anchorRef.current?.offsetParent;
    if (!viewport || !section) return;

    const update = () => {
      // Pinch zoom also shrinks the visual viewport, so ignore it while zoomed
      const open = viewport.scale < 1.1 && window.innerHeight - viewport.height > 120;
      if (!open) return setKeyboard(null);
      const top = viewport.offsetTop - section.getBoundingClientRect().top;
      setKeyboard({ top, bottom: top + viewport.height });
    };

    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('scroll', update);
    };
  }, []);

  const preferredTop =
    frame.boardTop + (quoteBottom === null ? frame.boardHeight * 0.58 : quoteBottom + QUOTE_GAP);
  const bottom = Math.min(frame.height, keyboard ? keyboard.bottom - 8 : Infinity);
  const minTop = Math.max(frame.boardTop, keyboard ? keyboard.top + 8 : 0);
  const top = Math.max(minTop, Math.min(preferredTop, bottom - MIN_HEIGHT));

  return (
    <motion.div
      ref={anchorRef}
      role="region"
      aria-label="Ask about Pablo"
      className={`pointer-events-none absolute inset-x-2 z-10 mx-auto max-w-xl ${keyboard ? '' : 'pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]'}`}
      style={{ top, height: Math.max(0, bottom - top) }}
      // Opacity only: a transform here would skew the shared-layout animation of the input
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.3 }}
    >
      <ChatInterface variant="ai-mode" onClose={onClose} />
    </motion.div>
  );
}
