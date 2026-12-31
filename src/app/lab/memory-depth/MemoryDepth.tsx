'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { mountMemory } from './scene';

export default function MemoryDepth() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    return mountMemory(
      container,
      () => setStatus('ready'),
      () => setStatus('error'),
    );
  }, []);

  return (
    <main className="fixed inset-0 z-[55] overflow-hidden bg-black text-white">
      <div
        ref={containerRef}
        role="img"
        aria-label="A 3D view of Pablo at a wooden pier railing at golden hour, the ocean and a beach town behind"
        className={`absolute inset-0 touch-none select-none transition-opacity duration-1000 ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
      />
      {status === 'error' && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/pablo_leyva_casual.JPG" alt="Pablo at the pier" className="absolute inset-0 h-full w-full object-contain" />
      )}

      {/* Warm light leak from the sun on the left, then a vignette. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 mix-blend-screen"
        style={{ background: 'radial-gradient(75% 55% at 0% 32%, rgba(255,150,70,0.16), transparent 70%)' }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(120% 100% at 50% 50%, transparent 55%, rgba(0,0,0,0.55) 100%)' }}
      />

      <Link
        href="/lab"
        className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] rounded-full bg-black/35 px-4 py-2.5 text-sm text-white/80 backdrop-blur-sm transition-colors hover:text-white"
      >
        ← Back
      </Link>
      <p className="pointer-events-none absolute inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] text-center font-display text-sm tracking-wide text-white/70 [text-shadow:0_1px_8px_rgba(0,0,0,0.9)]">
        The pier, golden hour
      </p>
    </main>
  );
}
