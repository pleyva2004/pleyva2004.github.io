import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Image from 'next/image';
import Link from 'next/link';
import AiModeGlow from './AiModeGlow';
import AiModePanel, { keyboardLift, type HeroFrame, type Span } from './AiModePanel';
import Magnetic from './Magnetic';
import Chalkboard from '@/components/chalkboard/Chalkboard';

const Hero: React.FC = () => {
  const [aiMode, setAiMode] = useState(false);
  const [quote, setQuote] = useState<Span | null>(null);
  const [frame, setFrame] = useState<HeroFrame>({ height: 0, boardTop: 0, boardHeight: 0 });
  const sectionRef = useRef<HTMLElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);

  const exitAiMode = useCallback(() => setAiMode(false), []);
  const handleQuoteLayout = useCallback((box: Span) => setQuote({ top: box.top, bottom: box.bottom }), []);

  // Measured ahead of time so the panel is already in place on its first frame
  useEffect(() => {
    const section = sectionRef.current;
    const board = boardRef.current;
    if (!section || !board) return;
    const observer = new ResizeObserver(() =>
      setFrame({ height: section.offsetHeight, boardTop: board.offsetTop, boardHeight: board.offsetHeight }),
    );
    observer.observe(section);
    observer.observe(board);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!aiMode) {
      if (restoreFocusRef.current) toggleRef.current?.focus({ preventScroll: true });
      restoreFocusRef.current = false;
      return;
    }
    restoreFocusRef.current = true;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) exitAiMode();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [aiMode, exitAiMode]);

  // On touch screens the page must not move under AI mode. iOS scrolls to a focused field even
  // through overflow: hidden, so the body is pinned in place, and any scroll that slips through is undone.
  useEffect(() => {
    if (!aiMode || !window.matchMedia('(pointer: coarse)').matches) return;
    const root = document.documentElement;
    const { style } = document.body;
    const previous = { rootOverflow: root.style.overflow, position: style.position, inset: style.inset, overflow: style.overflow };
    window.scrollTo(0, 0);
    root.style.overflow = 'hidden';
    Object.assign(style, { position: 'fixed', inset: '0', overflow: 'hidden' });
    const stayAtTop = () => {
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };
    window.addEventListener('scroll', stayAtTop);
    return () => {
      window.removeEventListener('scroll', stayAtTop);
      root.style.overflow = previous.rootOverflow;
      Object.assign(style, { position: previous.position, inset: previous.inset, overflow: previous.overflow });
    };
  }, [aiMode]);

  // Visible band of the hero while the on-screen keyboard is up, otherwise null
  const [keyboard, setKeyboard] = useState<Span | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const section = sectionRef.current;
    if (!aiMode || !viewport || !section) return;
    const update = () => {
      const box = section.getBoundingClientRect();
      const top = viewport.offsetTop - box.top;
      const bottom = top + viewport.height;
      // Measured against the hero rather than innerHeight, which Chrome on iOS shrinks along with the
      // visual viewport. Pinch zoom also shrinks the visual viewport, so it is ignored while zoomed.
      const open = viewport.scale < 1.1 && box.height - bottom > 120;
      setKeyboard(open ? { top, bottom } : null);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update);
      setKeyboard(null);
    };
  }, [aiMode]);
  const lift = aiMode ? keyboardLift(frame, quote, keyboard) : 0;

  // Magnetic pull only for mouse-like pointers; on touch a tap would leave the button offset
  const [hasFinePointer, setHasFinePointer] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setHasFinePointer(window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  }, []);

  return (
    // Top padding clears the fixed header
    <section ref={sectionRef} className="relative flex h-[100svh] min-h-[560px] flex-col overflow-hidden bg-black pt-[77px]">
      <div
        ref={boardRef}
        className="relative flex-1 min-h-0"
        // Slides up while the phone keyboard is open, so the quote stays in view above the chat
        style={lift ? { transform: `translateY(${-lift}px)` } : undefined}
      >
        <Chalkboard className="absolute inset-0" aiMode={aiMode} onQuoteLayout={handleQuoteLayout} />
      </div>

      {/* Chalk ledge */}
      <div
        // The docked chat overlaps this row, so its border would cut through the conversation
        className={`border-t pt-3 sm:pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] transition-colors duration-300 motion-reduce:transition-none ${aiMode ? 'border-transparent' : 'border-white/10'}`}
      >
        <motion.div
          className="mx-auto flex max-w-4xl items-center justify-center gap-4 px-3 sm:gap-6 sm:px-6"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.6, delay: 0.3 }}
        >
          {/* Default prefetching only: a forced full prefetch asks the static host for `?_rsc` data, gets HTML back and the tap then never navigates */}
          <Link
            href="/explore"
            aria-label="Explore Pablo's story"
            aria-hidden={aiMode}
            tabIndex={aiMode ? -1 : undefined}
            className={`group relative shrink-0 rounded-full ring-white/40 transition duration-300 hover:scale-105 hover:ring-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95 motion-reduce:transition-none ${aiMode ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
          >
            <Image
              src="/pablo_leyva_casual.JPG"
              alt=""
              width={144}
              height={144}
              priority
              className="h-11 w-11 sm:h-[72px] sm:w-[72px] rounded-full border-2 border-white/10 object-cover"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-white/10 bg-black/80 px-2 py-1 text-xs text-white/80 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 md:block pointer-coarse:hidden"
            >
              My story
            </span>
            {/* Touch screens have no hover, so the label stays visible as a badge on the photo */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-1.5 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-black/85 px-1.5 py-px text-[10px] font-medium leading-tight text-white/85 pointer-coarse:block"
            >
              My story
            </span>
          </Link>

          {/* Fixed-size slot so the row holds still while the toggle is swapped for the chat */}
          <div className="h-11 w-56 shrink-0 sm:h-12 sm:w-60">
            {!aiMode && (
              <Magnetic active={hasFinePointer && !reduceMotion}>
                <motion.button
                  ref={toggleRef}
                  type="button"
                  layoutId="chat-container"
                  style={{ borderRadius: 12 }}
                  aria-label="Ask me about Pablo"
                  className="group flex h-11 w-full cursor-pointer items-center justify-between rounded-xl pl-4 pr-2 border border-white/10 bg-white/5 text-white/90 transition-colors duration-200 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-12"
                  onClick={() => setAiMode(true)}
                >
                  <span className="whitespace-nowrap text-sm font-display tracking-tight">
                    Ask me about Pablo
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 group-hover:bg-white/20 transition-colors">
                    <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                    </svg>
                  </span>
                </motion.button>
              </Magnetic>
            )}
          </div>
        </motion.div>
      </div>

      <AnimatePresence>
        {aiMode && (
          <AiModePanel key="panel" frame={frame} quote={quote} keyboard={keyboard} lift={lift} onClose={exitAiMode} />
        )}
      </AnimatePresence>
      <AnimatePresence>{aiMode && <AiModeGlow key="glow" />}</AnimatePresence>
    </section>
  );
};

export default Hero;
