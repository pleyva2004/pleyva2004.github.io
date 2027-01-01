'use client';

import Link from 'next/link';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Chapter, LifeStory } from './types';

/**
 * All cards are stacked in one spot and crossfade; phones anchor them low, wider screens on the left.
 * The text scrolls while the footer stays put, so a long card never hides its equation.
 */
function Card({
  active,
  label,
  children,
  footer,
}: {
  active: boolean;
  label: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  // Fade the text's bottom edge only while part of it is still scrolled out of view
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const update = () => setMore(body.scrollHeight - body.scrollTop - body.clientHeight > 1);
    const observer = new ResizeObserver(update);
    observer.observe(body);
    for (const child of body.children) observer.observe(child);
    body.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      body.removeEventListener('scroll', update);
    };
  }, []);
  return (
    <article
      aria-label={label}
      inert={!active}
      className={`absolute inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] flex max-h-[42dvh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-black/60 p-5 backdrop-blur-md transition-[opacity,translate,visibility] duration-500 md:inset-x-auto md:bottom-auto md:left-12 md:top-1/2 md:max-h-[80dvh] md:w-[26rem] md:-translate-y-1/2 md:p-7 ${
        active
          ? 'visible opacity-100'
          : 'invisible translate-y-3 opacity-0 motion-reduce:translate-y-0 md:-translate-y-[calc(50%-0.75rem)] md:motion-reduce:-translate-y-1/2'
      }`}
    >
      <div
        ref={bodyRef}
        className={`custom-scrollbar min-h-0 overflow-y-auto ${
          more ? '[mask-image:linear-gradient(to_bottom,black_calc(100%-2.5rem),transparent)]' : ''
        }`}
      >
        {children}
      </div>
      {footer}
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
        <span className="md:hidden">Swipe up ↑</span>
        <span className="hidden md:inline">Scroll ↓</span>
      </p>
    </Card>
  );
}

export function ChapterCard({ chapter, active, last }: { chapter: Chapter; active: boolean; last: boolean }) {
  return (
    <Card
      active={active}
      label={chapter.title}
      footer={
        <div className="shrink-0">
          {chapter.equation && <ChalkEquation tex={chapter.equation} />}
          {last && (
            <Link
              href="/"
              className="mt-5 inline-flex min-h-11 items-center rounded-full border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white hover:bg-white/20"
            >
              Back to the board
            </Link>
          )}
        </div>
      }
    >
      {chapter.years && (
        <p className="text-sm tracking-widest text-white/60 [font-variant-caps:all-small-caps]">{chapter.years}</p>
      )}
      <h2 className="mt-1 font-display text-xl font-bold text-white md:text-2xl">{chapter.title}</h2>
      {chapter.setting && <p className="mt-1 text-sm text-white/60">{chapter.setting}</p>}
      <ul className="mt-3 space-y-2 text-sm leading-snug md:text-base md:leading-relaxed">
        {chapter.beats.map((beat, i) => (
          <li key={i} className="text-white/85">
            {beat.text}
          </li>
        ))}
      </ul>
    </Card>
  );
}
