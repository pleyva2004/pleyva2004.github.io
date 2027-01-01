'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import story from '@/data/life-story.json';
import SceneBackdrop from './SceneBackdrop';
import { ChapterCard, IntroCard } from './StoryCard';
import type { LifeStory, SceneStatus } from './types';

const { intro, chapters: allChapters }: LifeStory = story;
// Placeholders stay in the JSON for Pablo to fill in; visitors only see what's written.
const chapters = allChapters
  .map((chapter) => ({
    ...chapter,
    years: chapter.years.includes('TBD') ? '' : chapter.years,
    beats: chapter.beats.filter((beat) => beat.grounded),
  }))
  .filter((chapter) => chapter.beats.length > 0);
// Page 0 is the intro card, then one page per chapter.
const PAGES = chapters.length + 1;

const ARROW =
  'flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-lg text-white/80 backdrop-blur disabled:opacity-30';

export default function Explore() {
  const router = useRouter();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(0);
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<SceneStatus>('loading');
  const [introDone, setIntroDone] = useState(false);
  const handleIntroDone = useCallback(() => setIntroDone(true), []);
  // Without the 3D scene the story still reads over the photo.
  const open = introDone || status === 'failed';

  const onScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller?.clientHeight) return;
    const next = Math.min(PAGES - 1, Math.max(0, Math.round(scroller.scrollTop / scroller.clientHeight)));
    pageRef.current = next;
    setPage(next);
  };

  const goTo = useCallback((index: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({ top: index * scroller.clientHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        router.push('/');
        return;
      }
      // Space on a focused button or link keeps its usual meaning.
      if (!open || (e.key === ' ' && e.target instanceof Element && e.target.closest('a, button'))) return;
      const step = ['ArrowDown', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowUp', 'PageUp'].includes(e.key) ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      goTo(Math.min(PAGES - 1, Math.max(0, pageRef.current + step)));
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [router, goTo, open]);

  return (
    <main className="fixed inset-0 z-50 overflow-hidden bg-black">
      <SceneBackdrop
        pageRef={pageRef}
        pageCount={PAGES}
        status={status}
        onStatus={setStatus}
        onIntroDone={handleIntroDone}
      />

      {/* Native scroll snapping does the paging; the cards stay stuck on top and crossfade. */}
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className={`absolute inset-0 snap-y snap-mandatory overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          open ? 'overflow-y-auto overflow-x-hidden' : 'overflow-hidden'
        }`}
      >
        {/* The grid cell is as tall as all the pages, which gives the sticky layer room to stay put. */}
        <div className="grid grid-cols-1">
          <div
            className={`sticky top-0 z-10 h-[100dvh] self-start transition-opacity duration-700 [grid-area:1/1] ${
              open ? 'opacity-100' : 'invisible opacity-0'
            }`}
          >
            <IntroCard intro={intro} active={page === 0} />
            {chapters.map((chapter, i) => (
              <ChapterCard key={chapter.id} chapter={chapter} active={page === i + 1} last={i === chapters.length - 1} />
            ))}
          </div>
          <div aria-hidden="true" className="[grid-area:1/1]">
            {Array.from({ length: PAGES }, (_, i) => (
              <div key={i} className="h-[100dvh] snap-start snap-always" />
            ))}
          </div>
        </div>
      </div>

      {open && (
        <>
          {/* Phones: arrows, since a dot per chapter can't be a 44px target in one row. */}
          {/* Both navs sit above the sticky card layer (z-10), which otherwise takes their taps. */}
          <nav
            aria-label="Chapters"
            className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-3 md:hidden"
          >
            <button type="button" aria-label="Previous chapter" disabled={page === 0} onClick={() => goTo(page - 1)} className={ARROW}>
              ↑
            </button>
            <div aria-hidden="true" className="flex min-w-0 items-center gap-1.5">
              {Array.from({ length: PAGES }, (_, i) => (
                <span key={i} className={`h-1.5 rounded-full transition-all ${i === page ? 'w-4 bg-white' : 'w-1.5 bg-white/40'}`} />
              ))}
            </div>
            <button type="button" aria-label="Next chapter" disabled={page === PAGES - 1} onClick={() => goTo(page + 1)} className={ARROW}>
              ↓
            </button>
          </nav>
          <nav aria-label="Chapters" className="absolute bottom-16 right-2 top-16 z-20 hidden flex-col items-center justify-center md:flex">
            {Array.from({ length: PAGES }, (_, i) => (
              <button
                key={i}
                type="button"
                aria-label={i === 0 ? intro.title : chapters[i - 1].title}
                aria-current={i === page ? 'step' : undefined}
                onClick={() => goTo(i)}
                className="group flex max-h-11 min-h-0 w-11 flex-1 items-center justify-center"
              >
                <span
                  className={`w-2 rounded-full shadow-[0_0_6px_rgb(0_0_0/0.8)] transition-all ${
                    i === page ? 'h-5 bg-white' : 'h-2 bg-white/50 group-hover:bg-white/80'
                  }`}
                />
              </button>
            ))}
          </nav>
        </>
      )}

      {status !== 'ready' && (
        <p
          role="status"
          className={`pointer-events-none absolute inset-x-0 text-center text-sm text-white/60 [text-shadow:0_1px_8px_rgb(0_0_0/0.9)] ${
            status === 'loading' ? 'bottom-[max(4rem,env(safe-area-inset-bottom))]' : 'top-[max(5rem,env(safe-area-inset-top))] px-4'
          }`}
        >
          {status === 'loading' ? 'Rebuilding the moment…' : 'The 3D moment couldn’t be rebuilt here.'}
        </p>
      )}

      <Link
        href="/"
        aria-label="Close and go back to the board"
        className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-2xl leading-none text-white/80 backdrop-blur hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        ×
      </Link>
    </main>
  );
}
