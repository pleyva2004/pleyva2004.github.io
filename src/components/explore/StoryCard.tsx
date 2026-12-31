'use client';

import Link from 'next/link';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useMemo, type ReactNode } from 'react';
import type { Chapter, LifeStory } from './types';

/** All cards are stacked in one spot and crossfade; phones anchor them low, wider screens on the left. */
function Card({ active, label, children }: { active: boolean; label: string; children: ReactNode }) {
  return (
    <article
      aria-label={label}
      inert={!active}
      className={`custom-scrollbar absolute inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] max-h-[42dvh] overflow-y-auto rounded-2xl border border-white/10 bg-black/60 p-5 backdrop-blur-md transition-[opacity,translate,visibility] duration-500 md:inset-x-auto md:bottom-auto md:left-12 md:top-1/2 md:max-h-[80dvh] md:w-[26rem] md:-translate-y-1/2 md:p-7 ${
        active
          ? 'visible opacity-100'
          : 'invisible translate-y-3 opacity-0 motion-reduce:translate-y-0 md:-translate-y-[calc(50%-0.75rem)] md:motion-reduce:-translate-y-1/2'
      }`}
    >
      {children}
    </article>
  );
}

function ChalkEquation({ tex }: { tex: string }) {
  const html = useMemo(() => katex.renderToString(tex, { displayMode: true, throwOnError: false }), [tex]);
  return (
    <div
      className="mt-4 -rotate-1 overflow-x-auto overflow-y-hidden py-1 text-sm text-white/90 [text-shadow:0_0_2px_rgb(255_255_255/0.55),0_0_9px_rgb(255_255_255/0.2)] md:text-base [&_.katex-display]:m-0"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function IntroCard({ intro, active }: { intro: LifeStory['intro']; active: boolean }) {
  return (
    <Card active={active} label={intro.title}>
      <h1 className="font-display text-2xl font-bold text-white md:text-3xl">{intro.title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-white/80 md:text-base">{intro.subtitle}</p>
      <p aria-hidden="true" className="mt-4 text-xs uppercase tracking-[0.2em] text-white/50">
        <span className="md:hidden">Swipe up</span>
        <span className="hidden md:inline">Scroll</span> ↓
      </p>
    </Card>
  );
}

export function ChapterCard({ chapter, active, last }: { chapter: Chapter; active: boolean; last: boolean }) {
  return (
    <Card active={active} label={chapter.title}>
      <p className="text-sm tracking-widest text-white/60 [font-variant-caps:all-small-caps]">{chapter.years}</p>
      <h2 className="mt-1 font-display text-xl font-bold text-white md:text-2xl">{chapter.title}</h2>
      <ul className="mt-3 space-y-2 text-sm leading-snug md:text-base md:leading-relaxed">
        {chapter.beats.map((beat, i) => (
          // Placeholder text already begins "[To be written: …]".
          <li key={i} className={beat.grounded ? 'text-white/85' : 'italic text-white/40'}>
            {beat.text}
          </li>
        ))}
      </ul>
      {chapter.equation && <ChalkEquation tex={chapter.equation} />}
      {last && (
        <Link
          href="/"
          className="mt-5 inline-flex min-h-11 items-center rounded-full border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white hover:bg-white/20"
        >
          Back to the board
        </Link>
      )}
    </Card>
  );
}
