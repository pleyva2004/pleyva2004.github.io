// Imperative board: React never re-renders while chalk is moving.
import { createChalk, type Point } from './chalk';
import type { ChalkEquation } from './equations.generated';

const CHALK = '#f4f4ef';
const REST_OPACITY = 0.92;

// Stroke widths are in MathJax units (1000 = 1em).
const WRITE_STROKE = 28;
const REST_STROKE = 18;

const MS_PER_UNIT = 0.045;
const MIN_GLYPH_MS = 70;
const MAX_GLYPH_MS = 320;
const JITTER = 0.2;
const MIN_EQUATION_MS = 2000;
const MAX_EQUATION_MS = 4800;
const FILL_MS = 120;

const BETWEEN_MS = 600;
const FULL_BOARD_MS = 3000;
const ERASE_MS = 800;
const GHOST_OPACITY = 0.04;
const GHOST_MS = 2500;

const HOP_MIN_MS = 60;
const HOP_MAX_MS = 140;
const SWING_MIN_MS = 350;
const SWING_MAX_MS = 500;
const LIFT_MS = 120;
// Hops are taken out of the drawing time, down to this share, to hold the pacing.
const MIN_DRAW_SHARE = 0.6;

type Layout = { cols: number; rows: number; padding: number; fontPx: number };

type Item = {
  el: HTMLDivElement;
  svg: SVGSVGElement;
  slot: number;
  // Fixed per item so that a resize does not reshuffle the board.
  dx: number;
  dy: number;
  tilt: number;
};

function layoutFor(width: number): Layout {
  if (width >= 1024) {
    return { cols: 3, rows: 2, padding: 40, fontPx: Math.min(34, Math.max(26, width / 45)) };
  }
  if (width >= 640) return { cols: 2, rows: 2, padding: 24, fontPx: 25 };
  return { cols: 1, rows: 3, padding: 16, fontPx: 20 };
}

const random = (spread: number) => (Math.random() * 2 - 1) * spread;

const distanceBetween = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const hopMs = (distance: number) => Math.min(HOP_MAX_MS, HOP_MIN_MS + distance * 1.2);

// Maps a glyph's drawing progress to board pixels. Measured relative to the root svg and
// combined with the item's own box, so it survives resizes and doesn't rely on
// getScreenCTM including CSS transforms (WebKit has not always done so).
function tracer(item: Item, glyph: SVGGeometryElement, length: number): (progress: number) => Point {
  const isRect = glyph instanceof SVGRectElement;
  // A rect's own CTM would include the scaleX animation, so start from its parent.
  const source = (isRect ? glyph.parentNode : glyph) as SVGGraphicsElement;
  const root = item.svg.getScreenCTM();
  const own = source.getScreenCTM();
  let matrix = root && own ? root.inverse().multiply(own) : item.svg.createSVGMatrix();
  if (isRect) {
    const transform = glyph.transform.baseVal.consolidate();
    if (transform) matrix = matrix.multiply(transform.matrix);
  }
  const box = item.svg.viewBox.baseVal;

  return (progress) => {
    let x: number;
    let y: number;
    if (glyph instanceof SVGRectElement) {
      x = glyph.x.baseVal.value + length * progress;
      y = glyph.y.baseVal.value + glyph.height.baseVal.value / 2;
    } else {
      ({ x, y } = glyph.getPointAtLength(length * progress));
    }
    const { left, top, width, height } = item.el.style;
    const w = parseFloat(width);
    const h = parseFloat(height);
    const scale = w / box.width;
    const dx = (matrix.a * x + matrix.c * y + matrix.e - box.x) * scale - w / 2;
    const dy = (matrix.b * x + matrix.d * y + matrix.f - box.y) * scale - h / 2;
    const rad = (item.tilt * Math.PI) / 180;
    return {
      x: parseFloat(left) + w / 2 + dx * Math.cos(rad) - dy * Math.sin(rad),
      y: parseFloat(top) + h / 2 + dx * Math.sin(rad) + dy * Math.cos(rad),
    };
  };
}

export function createChalkboard(board: HTMLElement, equations: ChalkEquation[]): () => void {
  const animations = new Set<Animation>();
  const items = new Set<Item>();
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let layout: Layout | null = null;
  let generation = 0;
  let onScreen = true;
  let paused = document.hidden;
  const chalk = createChalk(board);
  chalk.setPaused(paused);

  // Every timed thing, pauses included, is an Animation, so pause/cancel covers all of it.
  function animate(el: Element, keyframes: Keyframe[] | null, options: KeyframeAnimationOptions) {
    const animation = el.animate(keyframes, options);
    animations.add(animation);
    if (paused) animation.pause();
    const done = animation.finished.then(
      () => void animations.delete(animation),
      (error: unknown) => {
        animations.delete(animation);
        throw error;
      },
    );
    // Cancelling rejects; callers that do not await must not surface that.
    done.catch(() => {});
    return { animation, done };
  }

  const run = (el: Element, keyframes: Keyframe[] | null, options: KeyframeAnimationOptions) =>
    animate(el, keyframes, options).done;

  const sleep = (ms: number) => run(board, null, { duration: ms });

  function place(item: Item) {
    if (!layout) return;
    const { cols, rows, padding, fontPx } = layout;
    const cellW = (board.clientWidth - padding * 2) / cols;
    const cellH = (board.clientHeight - padding * 2) / rows;
    const box = item.svg.viewBox.baseVal;
    const naturalW = (box.width / 1000) * fontPx;
    const naturalH = (box.height / 1000) * fontPx;
    // The margins leave room for the tilt and the stroke.
    // Multi-column boards keep a gutter so neighbouring equations don't read as one line.
    const scale = Math.max(0, Math.min(1, (cellW * (cols > 1 ? 0.84 : 0.95)) / naturalW, (cellH * 0.85) / naturalH));
    const w = naturalW * scale;
    const h = naturalH * scale;
    const slackX = Math.max(0, cellW - w) / 2;
    const slackY = Math.max(0, cellH - h) / 2;
    const col = item.slot % cols;
    const row = Math.floor(item.slot / cols);
    const x = padding + col * cellW + slackX + item.dx * Math.min(slackX * 0.7, 32);
    const y = padding + row * cellH + slackY + item.dy * Math.min(slackY * 0.7, 36);
    Object.assign(item.el.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${w}px`,
      height: `${h}px`,
      transform: `rotate(${item.tilt}deg)`,
    });
  }

  function createItem(equation: ChalkEquation, slot: number): Item {
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.color = CHALK;
    el.style.opacity = String(REST_OPACITY);
    el.innerHTML = equation.svg;
    const svg = el.querySelector('svg') as SVGSVGElement;
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('focusable', 'false');
    svg.style.display = 'block';
    svg.style.overflow = 'visible';
    svg.querySelectorAll('path').forEach((path) => {
      path.style.strokeWidth = String(REST_STROKE);
      path.style.strokeLinecap = 'round';
      path.style.strokeLinejoin = 'round';
    });
    const item = { el, svg, slot, dx: random(1), dy: random(1), tilt: random(1.5) };
    items.add(item);
    place(item);
    board.appendChild(el);
    return item;
  }

  function removeItem(item: Item) {
    item.el.remove();
    items.delete(item);
  }

  async function write(item: Item) {
    // MathJax emits empty paths (e.g. for spaces): they draw nothing, and getPointAtLength throws on them.
    const glyphs = Array.from(item.svg.querySelectorAll<SVGGeometryElement>('path, rect')).filter(
      (glyph) =>
        glyph instanceof SVGRectElement ? glyph.width.baseVal.value > 0 : glyph.getTotalLength() > 0,
    );
    const strokes = glyphs.map((glyph) => {
      glyph.style.opacity = '0';
      const length =
        glyph instanceof SVGRectElement ? glyph.width.baseVal.value : glyph.getTotalLength();
      const base = Math.min(MAX_GLYPH_MS, Math.max(MIN_GLYPH_MS, length * MS_PER_UNIT));
      return { glyph, length, ms: base * (1 + random(JITTER)) };
    });
    const total = strokes.reduce((sum, stroke) => sum + stroke.ms, 0);
    const pace =
      Math.min(MAX_EQUATION_MS, Math.max(MIN_EQUATION_MS, total)) / Math.max(total, 1);

    const traced = strokes.map((stroke) => ({ ...stroke, at: tracer(item, stroke.glyph, stroke.length) }));
    const drawing = total * Math.min(pace, 1.8);
    const hopping = traced
      .slice(1)
      .reduce((sum, { at }, i) => sum + hopMs(distanceBetween(traced[i].at(1), at(0))), 0);
    const share = Math.max(MIN_DRAW_SHARE, 1 - hopping / Math.max(drawing, 1));

    for (const [index, { glyph, length, ms, at }] of traced.entries()) {
      const duration = ms * Math.min(pace, 1.8) * share;
      const start = () => at(0);
      const distance = chalk.tip ? distanceBetween(chalk.tip, start()) : 0;
      // The first glyph is reached from another slot, along an arc.
      const swing = index === 0 && distance > 0;
      const travel = animate(board, null, {
        duration: swing
          ? Math.min(SWING_MAX_MS, SWING_MIN_MS + distance * 0.25)
          : hopMs(distance),
        easing: 'ease-in-out',
      });
      chalk.travel(travel.animation, start, swing ? Math.min(70, distance * 0.2) : 0);
      await travel.done;
      chalk.finish();
      glyph.style.opacity = '';
      if (glyph instanceof SVGRectElement) {
        glyph.style.transformBox = 'fill-box';
        glyph.style.transformOrigin = 'left center';
        const grow = animate(glyph, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
          duration,
          easing: 'ease-out',
        });
        chalk.draw(grow.animation, at);
        await grow.done;
        chalk.finish();
        continue;
      }
      glyph.style.fillOpacity = '0';
      glyph.style.strokeWidth = String(WRITE_STROKE);
      glyph.style.strokeDasharray = `${length} ${length}`;
      const stroke = animate(glyph, [{ strokeDashoffset: length }, { strokeDashoffset: 0 }], {
        duration,
        easing: 'ease-in-out',
      });
      chalk.draw(stroke.animation, at);
      await stroke.done;
      chalk.finish();
      glyph.style.strokeDasharray = '';
      glyph.style.fillOpacity = '';
      glyph.style.strokeWidth = String(REST_STROKE);
      // Not awaited: the hand has already moved on while the chalk fills in.
      run(
        glyph,
        [
          { fillOpacity: 0, strokeWidth: WRITE_STROKE },
          { fillOpacity: 1, strokeWidth: REST_STROKE },
        ],
        { duration: FILL_MS },
      );
    }
    // Not awaited: it comes to rest while the board moves on.
    chalk.lift(animate(board, null, { duration: LIFT_MS }).animation);
  }

  async function erase(item: Item) {
    const { el } = item;
    const from = el.style.transform;
    el.style.opacity = String(GHOST_OPACITY);
    el.style.filter = 'blur(3px)';
    await run(
      el,
      [
        { opacity: REST_OPACITY, filter: 'blur(0px)', transform: from },
        { opacity: 0.35, filter: 'blur(2px)', transform: `${from} translateX(10px) scaleX(1.03)` },
        { opacity: GHOST_OPACITY, filter: 'blur(3px)', transform: from },
      ],
      { duration: ERASE_MS, easing: 'ease-in-out' },
    );
    el.style.opacity = '0';
    // The ghost lingers underneath while the next equation is written over it.
    run(el, [{ opacity: GHOST_OPACITY }, { opacity: 0 }], { duration: GHOST_MS }).then(
      () => removeItem(item),
      () => {},
    );
  }

  async function loop(slots: number, current: number) {
    const shown: Item[] = [];
    let next = 0;
    const take = () => equations[next++ % equations.length];
    await sleep(BETWEEN_MS / 2);
    for (let slot = 0; slot < slots; slot++) {
      shown[slot] = createItem(take(), slot);
      await write(shown[slot]);
      await sleep(BETWEEN_MS);
    }
    // Slots were filled in order, so cycling through them always erases the oldest.
    for (let slot = 0; current === generation; slot = (slot + 1) % slots) {
      await sleep(FULL_BOARD_MS);
      await erase(shown[slot]);
      shown[slot] = createItem(take(), slot);
      await write(shown[slot]);
    }
  }

  function clear() {
    generation++;
    animations.forEach((animation) => animation.cancel());
    animations.clear();
    items.forEach(removeItem);
    chalk.reset();
  }

  function start() {
    clear();
    if (!layout) return;
    const slots = layout.cols * layout.rows;
    if (motion.matches) {
      equations.slice(0, slots).forEach(createItem);
      return;
    }
    const current = generation;
    loop(slots, current).catch((error: unknown) => {
      // A cancelled run rejects with AbortError; anything else is a real bug.
      if (current === generation) console.error(error);
    });
  }

  function syncPause() {
    paused = document.hidden || !onScreen;
    animations.forEach((animation) => (paused ? animation.pause() : animation.play()));
    chalk.setPaused(paused);
  }

  const resize = new ResizeObserver(() => {
    if (!board.clientWidth || !board.clientHeight) return;
    const previous = layout;
    layout = layoutFor(board.clientWidth);
    chalk.resize(board.clientWidth, board.clientHeight);
    // Height-only changes (mobile toolbars) just refit; a new slot count starts over.
    if (previous?.cols === layout.cols && previous.rows === layout.rows) items.forEach(place);
    else start();
  });
  const intersection = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    syncPause();
  });

  resize.observe(board);
  intersection.observe(board);
  document.addEventListener('visibilitychange', syncPause);
  motion.addEventListener('change', start);

  return () => {
    resize.disconnect();
    intersection.disconnect();
    document.removeEventListener('visibilitychange', syncPause);
    motion.removeEventListener('change', start);
    clear();
    chalk.destroy();
  };
}
