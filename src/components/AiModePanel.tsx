'use client';

import { motion, useReducedMotion } from 'framer-motion';
import ChatInterface from './ChatInterface';

/** Heights in px; `boardTop` is relative to the hero section. */
export interface HeroFrame {
  height: number;
  boardTop: number;
  boardHeight: number;
}

/** A vertical span in px: the quote's circle relative to the board, or the keyboard band relative to the hero. */
export interface Span {
  top: number;
  bottom: number;
}

// Small because the chat adds its own space: a faded strip above messages, a margin above chips
const QUOTE_GAP = 8;
// Room for the chips, the input, the bottom padding and a little conversation
const MIN_HEIGHT = 220;
// Kept between the panel and the keyboard, and between the quote and the header
const EDGE_GAP = 8;

/**
 * How far the board slides up while the keyboard is up, so the panel fits under the quote instead of covering it.
 * It stops before the quote reaches the header; past that the panel rises over the quote.
 */
export function keyboardLift(frame: HeroFrame, quote: Span | null, keyboard: Span | null): number {
  if (!keyboard || !quote) return 0;
  const shortfall = frame.boardTop + quote.bottom + QUOTE_GAP + MIN_HEIGHT - (keyboard.bottom - EDGE_GAP);
  const room = frame.boardTop + quote.top - Math.max(frame.boardTop, keyboard.top) - EDGE_GAP;
  return Math.max(0, Math.min(shortfall, room));
}

interface AiModePanelProps {
  frame: HeroFrame;
  /** The circle around the quote, relative to the board. */
  quote: Span | null;
  /** Visible band of the hero while the on-screen keyboard is up, otherwise null. */
  keyboard: Span | null;
  /** How far the board has slid up, from keyboardLift. */
  lift: number;
  onClose: () => void;
}

export default function AiModePanel({ frame, quote, keyboard, lift, onClose }: AiModePanelProps) {
  const reduceMotion = useReducedMotion();

  const preferredTop =
    frame.boardTop + (quote === null ? frame.boardHeight * 0.58 : quote.bottom - lift + QUOTE_GAP);
  const bottom = Math.min(frame.height, keyboard ? keyboard.bottom - EDGE_GAP : Infinity);
  const minTop = Math.max(frame.boardTop, keyboard ? keyboard.top + EDGE_GAP : 0);
  const top = Math.max(minTop, Math.min(preferredTop, bottom - MIN_HEIGHT));

  return (
    <motion.div
      role="region"
      aria-label="Ask about Pablo"
      className={`pointer-events-none absolute inset-x-2 z-10 mx-auto max-w-xl ${keyboard ? '' : 'pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]'}`}
      style={{ top, height: Math.max(0, bottom - top) }}
      // Opacity only: a transform here would skew the shared-layout animation of the input
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.3 }}
    >
      <ChatInterface variant="ai-mode" keyboardOpen={keyboard !== null} onClose={onClose} />
    </motion.div>
  );
}
