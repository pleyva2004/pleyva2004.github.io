// Imperative board: React never re-renders while chalk is moving.
import { layoutCenterpiece } from './centerpiece';
import { createChalk, type ChalkStick, type Point } from './chalk';
import { createEraser } from './eraser';
import type { ChalkEquation } from './equations.generated';
import { placeRound, type Spot } from './placement';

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

const ROUND_SIZE = 5;
const ROUND_HOLD_MS = 15_000; // Temporarily 15 s for testing; the design is 60 s.
const PICK_AHEAD_MS = 10_000; // The next round is chosen this long before the hold ends.
// A larger height change than this is a real resize, not a mobile toolbar.
const MAX_HEIGHT_DRIFT_PX = 100;

const BETWEEN_MS = 600;

const HOP_MIN_MS = 60;
const HOP_MAX_MS = 140;
const SWING_MIN_MS = 150;
const SWING_MAX_MS = 220;
const LIFT_MS = 120;
const LINE_PAUSE_MS = 80;
const CIRCLE_MS = 1000;
const CIRCLE_JUMP_PX = 120;
// Hops are taken out of the drawing time, down to this share, to hold the pacing.
const MIN_DRAW_SHARE = 0.6;

// The quote is written briskly. These are scheduled drawing times per line: each glyph also
// costs about a frame to hand over, so a line takes roughly 0.4s longer on screen.
const QUOTE_RATE = 0.28;
const QUOTE_MIN_MS = 600;
const QUOTE_MAX_MS = 750;
const QUOTE_SNAP_EM = 0.9; // A shorter hop is over too soon to see, so the chalk just moves.
const QUOTE_HOP_MAX_MS = 50;
const QUOTE_JUMP_PX = 90;

// Equations of a round are written together, deliberately out of step.
const APPEAR_MS = 200;
const START_SPREAD_MS = 350;
const SPEED_SPREAD = 0.15;
const CHALK_FADE_MS = 200;

type Layout = {
  padding: number; // Around the centerpiece.
  fontPx: number;
  textPx: number;
  margin: number; // Between the equations and the board's edges.
  gap: number; // Twice this is kept clear around the circle.
  spacing: { minPx: number; share: number }; // Between equations.
};

type Item = {
  el: HTMLDivElement;
  svg: SVGSVGElement;
  tilt: number;
  // Null for the centerpiece, which is laid out on its own. `dy` is from the board's middle,
  // so that equations move with the circle when the height changes a little.
  spot: { left: number; dy: number; width: number; height: number } | null;
};

function layoutFor(width: number): Layout {
  const spacing = width >= 640 ? { minPx: 80, share: 0.09 } : { minPx: 44, share: 0.1 };
  if (width >= 1024) {
    return {
      padding: 40,
      fontPx: Math.min(34, Math.max(26, width / 45)),
      textPx: Math.min(38, Math.max(30, width / 36)),
      margin: 32,
      gap: 36,
      spacing,
    };
  }
  if (width >= 640) return { padding: 24, fontPx: 25, textPx: 27, margin: 32, gap: 36, spacing };
  const textPx = Math.min(20, Math.max(17, width / 21));
  return { padding: 16, fontPx: 20, textPx, margin: 16, gap: 20, spacing };
}

const random = (spread: number) => (Math.random() * 2 - 1) * spread;

// Outside production, `?hold=<seconds>` shortens the hold so the erase can be checked.
function roundTiming(): { holdMs: number; pickAheadMs: number } {
  let holdMs = ROUND_HOLD_MS;
  if (process.env.NODE_ENV !== 'production') {
    const seconds = Number(new URLSearchParams(window.location.search).get('hold'));
    if (Number.isFinite(seconds) && seconds > 0) holdMs = seconds * 1000;
  }
  return { holdMs, pickAheadMs: Math.min(PICK_AHEAD_MS, holdMs / 2) };
}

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

export function createChalkboard(
  board: HTMLElement,
  equations: ChalkEquation[],
  centerpiece: ChalkEquation[],
): () => void {
  const animations = new Set<Animation>();
  const items = new Set<Item>();
  // The centerpiece is kept apart from `items`: it is never erased.
  let quote: Item[] = [];
  let circle: { svg: SVGSVGElement; path: SVGPathElement } | null = null;
  let circleSize = { halfWidth: 0, halfHeight: 0 };
  // The board size the current round was placed for; null until there is a round.
  let placedFor: { width: number; height: number } | null = null;
  let introDone = false;
  const phases: [number, number] = [Math.random() * 2 * Math.PI, Math.random() * 2 * Math.PI];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let layout: Layout | null = null;
  let generation = 0;
  let onScreen = true;
  let paused = document.hidden;
  const chalk = createChalk(board);
  chalk.setPaused(paused);
  // Writes the quote and rests beside it; the equations get sticks of their own.
  let quoteChalk: ChalkStick | null = null;

  // Every timed thing, pauses included, is an Animation, so pause/cancel covers all of it.
  function animate(el: Element, keyframes: Keyframe[] | null, options: KeyframeAnimationOptions) {
    const { duration } = options;
    // animate() throws on a negative or NaN duration, which would end the whole loop.
    const valid = typeof duration !== 'number' || (Number.isFinite(duration) && duration >= 0);
    const animation = el.animate(keyframes, valid ? options : { ...options, duration: HOP_MIN_MS });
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

  const eraser = createEraser(board, animate, chalk);

  function place(item: Item) {
    if (!item.spot) return;
    const { left, dy, width, height } = item.spot;
    const top = Math.max(0, Math.min(board.clientHeight - height, board.clientHeight / 2 + dy));
    Object.assign(item.el.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
      transform: `rotate(${item.tilt}deg)`,
    });
  }

  function buildItem(equation: ChalkEquation): Item {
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
    return { el, svg, tilt: 0, spot: null };
  }

  function mount(item: Item) {
    items.add(item);
    place(item);
    board.appendChild(item.el);
  }

  // Distinct pool indices, taking ones outside `avoid` first.
  function pickIndices(avoid: number[]): number[] {
    const order = equations.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const fresh = order.filter((i) => !avoid.includes(i));
    return [...fresh, ...order.filter((i) => avoid.includes(i))].slice(0, ROUND_SIZE);
  }

  // Gives each equation a spot; the ones that don't fit are left out of the round.
  function prepareRound(picked: number[]): { indices: number[]; round: Item[] } {
    if (!layout) return { indices: [], round: [] };
    const width = board.clientWidth;
    const height = board.clientHeight;
    const built = picked.map((index) => ({ index, item: buildItem(equations[index]) }));
    const spots = placeRound(
      built.map(({ item }) => {
        const box = item.svg.viewBox.baseVal;
        return { width: box.width / 1000, height: box.height / 1000 };
      }),
      { ...layout, board: { width, height }, circle: circleSize },
    );
    placedFor = { width, height };

    const placed = built.flatMap(({ index, item }, i) => {
      const spot: Spot | null = spots[i];
      if (!spot) return [];
      item.tilt = spot.tilt;
      item.spot = { left: spot.left, dy: spot.top - height / 2, width: spot.width, height: spot.height };
      return [{ index, item }];
    });
    const indices = placed.map(({ index }) => index);
    board.dataset.equationIndices = indices.join(',');
    board.dataset.nextEquationIndices = '';
    return { indices, round: placed.map(({ item }) => item) };
  }

  function placeCenterpiece() {
    if (!layout || !circle) return;
    const { lines, path, strokeWidth, halfWidth, halfHeight } = layoutCenterpiece(
      quote.map((line) => line.svg.viewBox.baseVal),
      board.clientWidth,
      board.clientHeight,
      layout.textPx,
      layout.padding,
      phases,
    );
    quote.forEach(({ el }, i) => {
      const { left, top, width, height } = lines[i];
      Object.assign(el.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
      });
    });
    circle.path.setAttribute('d', path);
    circle.path.style.strokeWidth = String(strokeWidth);
    circleSize = { halfWidth, halfHeight };
  }

  function createCenterpiece() {
    quote = centerpiece.map(buildItem);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    // Its coordinates are board pixels.
    Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', overflow: 'visible' });
    const path = document.createElementNS(ns, 'path');
    // Normalised, so the dash animation survives the path being redrawn on resize.
    path.setAttribute('pathLength', '1');
    Object.assign(path.style, {
      fill: 'none',
      stroke: CHALK,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      opacity: String(REST_OPACITY),
    });
    svg.appendChild(path);
    circle = { svg, path };
    placeCenterpiece();
    board.append(...quote.map((line) => line.el), svg);
  }

  function removeCenterpiece() {
    quote.forEach((line) => line.el.remove());
    quote = [];
    circle?.svg.remove();
    circle = null;
  }

  async function drawCircle(stick: ChalkStick) {
    if (!circle) return;
    const { path } = circle;
    // Copied out: an SVGPoint's x and y are prototype getters, so spreading one loses them.
    const at = (progress: number): Point => {
      const { x, y } = path.getPointAtLength(path.getTotalLength() * progress);
      return { x, y };
    };
    const distance = stick.tip ? distanceBetween(stick.tip, at(0)) : 0;
    const travel = animate(board, null, {
      duration: Math.min(SWING_MAX_MS, SWING_MIN_MS + distance * 0.15),
      easing: 'ease-in-out',
    });
    stick.travel(travel.animation, () => at(0), Math.min(70, distance * 0.2));
    await travel.done;
    stick.finish();
    path.style.opacity = String(REST_OPACITY);
    path.style.strokeDasharray = '1 2';
    const stroke = animate(path, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
      duration: CIRCLE_MS,
      easing: 'cubic-bezier(0.4, 0.1, 0.5, 0.9)',
    });
    stick.draw(stroke.animation, at, CIRCLE_JUMP_PX);
    await stroke.done;
    stick.finish();
    path.style.strokeDasharray = '';
    stick.lift(animate(board, null, { duration: LIFT_MS }).animation);
  }

  function removeItem(item: Item) {
    item.el.remove();
    items.delete(item);
  }

  // Hides the item's glyphs and works out how to stroke them. The item must be on the board.
  function prepareStrokes(item: Item) {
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
    return strokes.map((stroke) => ({ ...stroke, at: tracer(item, stroke.glyph, stroke.length) }));
  }

  type Strokes = ReturnType<typeof prepareStrokes>;

  // How much to stretch each glyph's natural time for an equation written at the usual pace.
  function equationScale(strokes: Strokes): number {
    const total = strokes.reduce((sum, stroke) => sum + stroke.ms, 0);
    const pace =
      Math.min(MAX_EQUATION_MS, Math.max(MIN_EQUATION_MS, total)) / Math.max(total, 1);
    const drawing = total * Math.min(pace, 1.8);
    const hopping = strokes
      .slice(1)
      .reduce((sum, { at }, i) => sum + hopMs(distanceBetween(strokes[i].at(1), at(0))), 0);
    const share = Math.max(MIN_DRAW_SHARE, 1 - hopping / Math.max(drawing, 1));
    return Math.min(pace, 1.8) * share;
  }

  function quoteScale(strokes: Strokes): number {
    const total = strokes.reduce((sum, stroke) => sum + stroke.ms, 0);
    const target = Math.min(QUOTE_MAX_MS, Math.max(QUOTE_MIN_MS, total * QUOTE_RATE));
    return target / Math.max(total, 1);
  }

  async function write(
    strokes: Strokes,
    stick: ChalkStick,
    { brisk = false, speed = 1 }: { brisk?: boolean; speed?: number } = {},
  ) {
    const scale = (brisk ? quoteScale(strokes) : equationScale(strokes)) / speed;
    const snapPx = brisk && layout ? layout.textPx * QUOTE_SNAP_EM : 0;

    for (const [index, { glyph, length, ms, at }] of strokes.entries()) {
      const duration = ms * scale;
      const start = () => at(0);
      const distance = stick.tip ? distanceBetween(stick.tip, start()) : 0;
      // The quote's next line is reached along an arc.
      const swing = brisk && index === 0 && distance > 0;
      if (!brisk || swing || distance > snapPx) {
        const travel = animate(board, null, {
          duration: swing
            ? Math.min(SWING_MAX_MS, SWING_MIN_MS + distance * 0.15)
            : brisk
              ? Math.min(QUOTE_HOP_MAX_MS, 16 + distance * 0.4)
              : hopMs(distance) / speed,
          easing: 'ease-in-out',
        });
        stick.travel(travel.animation, start, swing ? Math.min(70, distance * 0.2) : 0);
        await travel.done;
        stick.finish();
      }
      const jump = brisk ? QUOTE_JUMP_PX : undefined;
      glyph.style.opacity = '';
      if (glyph instanceof SVGRectElement) {
        glyph.style.transformBox = 'fill-box';
        glyph.style.transformOrigin = 'left center';
        const grow = animate(glyph, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
          duration,
          easing: 'ease-out',
        });
        stick.draw(grow.animation, at, jump);
        await grow.done;
        stick.finish();
        continue;
      }
      glyph.style.fillOpacity = '0';
      glyph.style.strokeWidth = String(WRITE_STROKE);
      glyph.style.strokeDasharray = `${length} ${length}`;
      const stroke = animate(glyph, [{ strokeDashoffset: length }, { strokeDashoffset: 0 }], {
        duration,
        easing: 'ease-in-out',
      });
      stick.draw(stroke.animation, at, jump);
      await stroke.done;
      stick.finish();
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
    stick.lift(animate(board, null, { duration: LIFT_MS }).animation);
  }

  function fadeOutChalk(stick: ChalkStick) {
    if (stick.element.style.opacity === '0') return Promise.resolve();
    stick.element.style.opacity = '0';
    return run(stick.element, [{ opacity: 1 }, { opacity: 0 }], { duration: CHALK_FADE_MS });
  }

  function fadeInChalk(stick: ChalkStick) {
    stick.element.style.opacity = '';
    return run(stick.element, [{ opacity: 0 }, { opacity: 1 }], { duration: CHALK_FADE_MS });
  }

  // One equation of a round, with its own stick from appearing to fading away.
  async function writeEquation(item: Item) {
    mount(item);
    // Hidden before anything yields, so nothing flashes.
    const strokes = prepareStrokes(item);
    if (!strokes.length) return;
    const stick = chalk.addStick();
    stick.place(strokes[0].at(0));
    await run(
      stick.face,
      [
        { opacity: 0, transform: 'scale(1.35)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: APPEAR_MS, easing: 'ease-out' },
    );
    await sleep(Math.random() * START_SPREAD_MS);
    await write(strokes, stick, { speed: 1 + random(SPEED_SPREAD) });
    // Not awaited: the hold is counted from the last stroke, not from the last fade.
    fadeOutChalk(stick).then(stick.remove, () => {});
  }

  async function writeCenterpiece() {
    await sleep(BETWEEN_MS / 2);
    const stick = (quoteChalk = chalk.addStick());
    for (const line of quote) {
      // The glyphs are hidden before anything yields, so nothing flashes.
      line.el.style.visibility = '';
      await write(prepareStrokes(line), stick, { brisk: true });
      await sleep(LINE_PAUSE_MS);
    }
    await drawCircle(stick);
    introDone = true;
  }

  // Write, hold, erase, forever. The hold is made of sleeps, so it pauses with everything else.
  async function playRounds(current: number) {
    await sleep(BETWEEN_MS);
    const { holdMs, pickAheadMs } = roundTiming();
    let picked = pickIndices([]);
    while (current === generation) {
      const { indices, round } = prepareRound(picked);
      // Not awaited: the quote's chalk leaves as the others arrive.
      if (quoteChalk) fadeOutChalk(quoteChalk).catch(() => {});
      await Promise.all(round.map(writeEquation));
      await sleep(holdMs - pickAheadMs);
      picked = pickIndices(indices);
      board.dataset.nextEquationIndices = picked.join(',');
      await sleep(pickAheadMs);
      await eraser.erase(round, removeItem);
      if (quoteChalk) await fadeInChalk(quoteChalk);
    }
  }

  // Cancels everything in flight and returns a check for whether a new run is still current.
  function cancel(): () => boolean {
    const current = ++generation;
    animations.forEach((animation) => animation.cancel());
    animations.clear();
    items.forEach(removeItem);
    chalk.reset();
    quoteChalk = null;
    eraser.reset();
    placedFor = null;
    board.dataset.equationIndices = '';
    board.dataset.nextEquationIndices = '';
    return () => current === generation;
  }

  function guard(run: Promise<void>, isCurrent: () => boolean) {
    run.catch((error: unknown) => {
      // A cancelled run rejects with AbortError; anything else is a real bug.
      if (isCurrent()) console.error(error);
    });
  }

  // New equations in new places, leaving the centerpiece as it is.
  function startRounds() {
    const isCurrent = cancel();
    if (motion.matches) prepareRound(pickIndices([])).round.forEach(mount);
    else guard(playRounds(generation), isCurrent);
  }

  function clear() {
    cancel();
    removeCenterpiece();
    introDone = false;
  }

  function start() {
    clear();
    if (!layout) return;
    // First, because the equations are placed around it.
    createCenterpiece();
    if (motion.matches) {
      introDone = true;
      startRounds();
      return;
    }
    quote.forEach((line) => (line.el.style.visibility = 'hidden'));
    if (circle) circle.path.style.opacity = '0';
    const current = generation;
    const isCurrent = () => current === generation;
    guard(
      writeCenterpiece().then(() => playRounds(current)),
      isCurrent,
    );
  }

  function syncPause() {
    paused = document.hidden || !onScreen;
    animations.forEach((animation) => (paused ? animation.pause() : animation.play()));
    chalk.setPaused(paused);
  }

  const resize = new ResizeObserver(() => {
    if (!board.clientWidth || !board.clientHeight) return;
    const first = !layout;
    layout = layoutFor(board.clientWidth);
    chalk.resize(board.clientWidth, board.clientHeight);
    if (first) return start();
    placeCenterpiece();
    // Small height changes (mobile toolbars) keep the round; anything bigger gets a fresh one.
    const resized =
      placedFor &&
      (Math.abs(board.clientWidth - placedFor.width) > 2 ||
        Math.abs(board.clientHeight - placedFor.height) > MAX_HEIGHT_DRIFT_PX);
    if (introDone && resized) startRounds();
    else items.forEach(place);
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
    eraser.destroy();
    chalk.destroy();
  };
}
