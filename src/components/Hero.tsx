import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Image from 'next/image';
import ChatInterface from './ChatInterface';
import Magnetic from './Magnetic';
import Chalkboard from '@/components/chalkboard/Chalkboard';

const fullText = "AI is the great equalizer. Build what you wish existed.";

// Owns the typewriter state so each tick doesn't re-render the chalkboard.
const Quote: React.FC = () => {
  // Simple typewriter effect
  const [text, setText] = useState('');

  useEffect(() => {
    let i = 0;
    const timer = setInterval(() => {
      if (i <= fullText.length) {
        setText(fullText.slice(0, i));
        i++;
      } else {
        clearInterval(timer);
      }
    }, 50);
    return () => clearInterval(timer);
  }, []);

  return (
    <blockquote className="grid min-w-0 flex-1 text-xs sm:text-base lg:text-lg leading-snug sm:leading-relaxed text-white/85 font-display tracking-wide">
      <span className="sr-only">{fullText}</span>
      {/* Invisible full quote reserves the final size, so the row doesn't shift while typing */}
      <span aria-hidden="true" className="invisible [grid-area:1/1]">
        {fullText}
        <span className="ml-1">|</span>
      </span>
      <span aria-hidden="true" className="[grid-area:1/1]">
        {text}
        {text.length < fullText.length && <span className="animate-pulse ml-1">|</span>}
      </span>
    </blockquote>
  );
};

const Hero: React.FC = () => {
  // Chat expansion state
  const [isChatExpanded, setIsChatExpanded] = useState(false);

  // Magnetic pull only for mouse-like pointers; on touch a tap would leave the button offset
  const [hasFinePointer, setHasFinePointer] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setHasFinePointer(window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  }, []);

  return (
    // Top padding clears the fixed header, plus the nav pill below it on mobile
    <section className="relative flex h-[100svh] min-h-[560px] flex-col overflow-hidden bg-black pt-36 md:pt-[77px]">
      <div className="relative flex-1 min-h-0 md:mx-28">
        <Chalkboard className="absolute inset-0" />
      </div>

      {/* Chalk ledge */}
      <div className="border-t border-white/10 pt-3 sm:pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <motion.div
          className="mx-auto flex max-w-4xl items-center gap-3 px-3 sm:gap-6 sm:px-6"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.6, delay: 0.3 }}
        >
          <Image
            src="/pablo_leyva_casual.JPG"
            alt="Pablo Leyva"
            width={144}
            height={144}
            priority
            className="h-11 w-11 sm:h-[72px] sm:w-[72px] shrink-0 rounded-full border-2 border-white/10 object-cover"
          />

          <Quote />

          {/* Fixed-size slot so the row holds still while the toggle is swapped for the chat */}
          <div className="h-11 w-11 shrink-0 sm:h-12 sm:w-60">
            {!isChatExpanded && (
              <Magnetic active={hasFinePointer && !reduceMotion}>
                <motion.button
                  type="button"
                  layoutId="chat-container"
                  aria-label="Ask me about Pablo"
                  className="group flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/90 transition-colors duration-200 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-12 sm:w-full sm:justify-between sm:rounded-xl sm:pl-4 sm:pr-2"
                  onClick={() => setIsChatExpanded(true)}
                >
                  <span className="hidden sm:inline whitespace-nowrap text-sm font-display tracking-tight">
                    Ask me about Pablo
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full sm:bg-white/10 sm:group-hover:bg-white/20 transition-colors">
                    <svg aria-hidden="true" className="h-5 w-5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                    </svg>
                  </span>
                </motion.button>
              </Magnetic>
            )}
          </div>
        </motion.div>
      </div>

      {/* Chat Interface */}
      <AnimatePresence>
        {isChatExpanded && (
          <ChatInterface
            onClose={() => setIsChatExpanded(false)}
          />
        )}
      </AnimatePresence>
    </section>
  );
};

export default Hero;
