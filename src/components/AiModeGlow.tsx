'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';

const WHITE = '255,255,255';
const SILVER = '200,203,210';
const GREY = '120,122,128';

// speed is in revolutions/sec (negative = counter-clockwise), radius is a fraction of (w + h) / 2.
const BLOBS = [
  { phase: 0.0, speed: 0.055, rFrac: 0.42, color: WHITE, alpha: 0.9, breath: 1.1 },
  { phase: 0.15, speed: -0.04, rFrac: 0.35, color: SILVER, alpha: 0.75, breath: 0.8 },
  { phase: 0.3, speed: 0.032, rFrac: 0.5, color: GREY, alpha: 0.85, breath: 0.6 },
  { phase: 0.44, speed: -0.07, rFrac: 0.24, color: WHITE, alpha: 0.8, breath: 1.7 },
  { phase: 0.58, speed: 0.08, rFrac: 0.2, color: SILVER, alpha: 0.7, breath: 2.1 },
  { phase: 0.72, speed: -0.03, rFrac: 0.46, color: SILVER, alpha: 0.65, breath: 0.9 },
  { phase: 0.86, speed: 0.045, rFrac: 0.3, color: WHITE, alpha: 0.55, breath: 1.4 },
];

const INTRO_SECONDS = 0.9;

// Maps u in [0, 1) onto the rectangle's perimeter, clockwise from the top-left corner.
function perimeterPoint(u: number, w: number, h: number): [number, number] {
  let d = u * 2 * (w + h);
  if (d < w) return [d, 0];
  d -= w;
  if (d < h) return [w, d];
  d -= h;
  if (d < w) return [w - d, h];
  return [0, h - (d - w)];
}

export default function AiModeGlow() {
  const reduceMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const mask = document.createElement('canvas');
    const maskCtx = mask.getContext('2d');
    if (!canvas || !ctx || !maskCtx) return;

    let w = 0;
    let h = 0;
    let k = 1;
    let baseBand = 0;
    let frame = 0;
    const start = performance.now();

    const buildMask = (band: number) => {
      const depth = 3.5 * band;
      maskCtx.setTransform(1, 0, 0, 1, 0, 0);
      maskCtx.clearRect(0, 0, mask.width, mask.height);
      maskCtx.setTransform(k, 0, 0, k, 0, 0);

      // Gradient from the edge (x0, y0) inward to (x1, y1), painted over the strip's rect.
      const strip = (x0: number, y0: number, x1: number, y1: number, rect: [number, number, number, number]) => {
        const gradient = maskCtx.createLinearGradient(x0, y0, x1, y1);
        gradient.addColorStop(0, 'rgba(0,0,0,1)');
        gradient.addColorStop(0.09, 'rgba(0,0,0,0.9)');
        gradient.addColorStop(0.29, 'rgba(0,0,0,0.35)');
        gradient.addColorStop(0.63, 'rgba(0,0,0,0.08)');
        gradient.addColorStop(1, 'rgba(0,0,0,0)');
        maskCtx.fillStyle = gradient;
        maskCtx.fillRect(...rect);
      };

      strip(0, 0, 0, depth, [0, 0, w, depth]);
      strip(w, 0, w - depth, 0, [w - depth, 0, depth, h]);
      strip(0, h, 0, h - depth, [0, h - depth, w, depth]);
      strip(0, 0, depth, 0, [0, 0, depth, h]);
    };

    // 1 at mount, 0 once the intro is over: 1 - easeOutCubic(progress).
    const introLeft = (t: number) => (1 - Math.min(t / INTRO_SECONDS, 1)) ** 3;
    const introBand = (t: number) => baseBand * (1 + 1.6 * introLeft(t));
    const elapsed = (now: number) => Math.max(0, (now - start) / 1000);

    const draw = (t: number, surge: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(150,152,158,0.16)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (const blob of BLOBS) {
        const u = (((blob.phase + blob.speed * t) % 1) + 1) % 1;
        const [x, y] = perimeterPoint(u, w, h);
        const r = (blob.rFrac * (w + h)) / 2;
        const intensity = 0.75 + 0.25 * Math.sin(t * blob.breath + blob.phase * 2 * Math.PI);
        const a = Math.min(blob.alpha * intensity * surge, 1);
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
        gradient.addColorStop(0, `rgba(${blob.color},${a})`);
        gradient.addColorStop(0.5, `rgba(${blob.color},${a * 0.4})`);
        gradient.addColorStop(1, `rgba(${blob.color},0)`);
        ctx.fillStyle = gradient;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      }

      ctx.globalCompositeOperation = 'destination-in';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(mask, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.setTransform(k, 0, 0, k, 0, 0);
    };

    // Low-res canvas stretched by CSS: the upscale is the blur, since real blur filters are too slow on phones.
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      k = Math.min(0.5, 480 / Math.max(w, h));
      canvas.width = mask.width = Math.round(w * k);
      canvas.height = mask.height = Math.round(h * k);
      baseBand = Math.min(Math.max(Math.min(w, h) * 0.028, 9), 16);

      if (reduceMotion) {
        buildMask(baseBand);
        draw(0, 1);
      } else {
        buildMask(introBand(elapsed(performance.now())));
      }
    };

    let introDone = false;
    const tick = (now: number) => {
      const t = elapsed(now);
      if (!introDone) {
        buildMask(introBand(t));
        introDone = t >= INTRO_SECONDS;
      }
      draw(t, 1 + 0.6 * introLeft(t));
      frame = requestAnimationFrame(tick);
    };

    resize();
    window.addEventListener('resize', resize);
    if (!reduceMotion) frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [reduceMotion]);

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.4 }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </motion.div>
  );
}
