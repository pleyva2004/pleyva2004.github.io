// The felt eraser: wipes equations off the board, leaving a smear and shedding dust.
import type { createChalk, Point } from './chalk';

const SMALL_BOARD = 640;
const SIZE = { width: 84, height: 34 };
const SIZE_SMALL = { width: 58, height: 24 };

const MIN_WIPE_MS = 900;
const MAX_WIPE_MS = 1600;
const SAMPLES_PER_PASS = 40; // Fixed steps, so the wiped shape doesn't depend on frame rate.
const ROW_STEP = 0.78; // Of the eraser's height, so passes overlap.
const WIPE_PAD = 4; // Wiped beyond the equation's box, for strokes that overhang it.
const MIN_REACH = 14; // Half a scrub, even for an equation narrower than the eraser.
const WOBBLE_DEG = 4;

const APPEAR_MS = 280;
const LEAVE_MS = 320;

const SMEAR_PAD = 6; // Less than the gap kept around the circled quote.
const STREAKS = 9;
const SMEAR_MIN_MS = 4000;
const SMEAR_MAX_MS = 6000;
const DUST_SPACING = 3;
const DUST_SPACING_SMALL = 5;

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The `id` of a smear's fade, so that an interruption can leave it running. */
export const SMEAR_FADE_ID = 'smear-fade';

export type Animate = (
  el: Element,
  keyframes: Keyframe[] | null,
  options: KeyframeAnimationOptions,
) => { animation: Animation; done: Promise<void> };

export type Wipeable = { el: HTMLElement; svg: SVGSVGElement; tilt: number };

/** The eraser's centre and rotation (degrees). */
type Pose = Point & { angle: number };

const between = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

function rotate(x: number, y: number, degrees: number): Point {
  const rad = (degrees * Math.PI) / 180;
  return { x: x * Math.cos(rad) - y * Math.sin(rad), y: x * Math.sin(rad) + y * Math.cos(rad) };
}

// The equation's untilted box on the board; read live, so a resize is followed.
function boxOf({ el }: Wipeable) {
  const { left, top, width, height } = el.style;
  return {
    left: parseFloat(left),
    top: parseFloat(top),
    width: parseFloat(width),
    height: parseFloat(height),
  };
}

function createBlock(): HTMLDivElement {
  const id = `eraser-${Math.random().toString(36).slice(2, 8)}`;
  const block = document.createElement('div');
  block.setAttribute('aria-hidden', 'true');
  Object.assign(block.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    zIndex: '2',
    display: 'none',
    pointerEvents: 'none',
    filter: 'drop-shadow(0 5px 5px rgba(0,0,0,.65))',
    willChange: 'transform',
  });
  // Chalk caught in the felt: mostly fine grey mottling, heavier along the wiping edge.
  const specks = Array.from({ length: 90 }, (_, i) => {
    const low = i % 3 === 0;
    return (
      `<circle cx="${between(3, 81).toFixed(1)}" cy="${(low ? between(28, 32) : between(17, 31)).toFixed(1)}"` +
      ` r="${between(0.3, low ? 1.6 : 1.1).toFixed(1)}" fill="#f4f4ef" fill-opacity="${between(0.12, low ? 0.7 : 0.4).toFixed(2)}"/>`
    );
  }).join('');
  block.innerHTML =
    `<svg width="100%" height="100%" viewBox="0 0 84 34" preserveAspectRatio="none" style="display:block;overflow:visible">` +
    `<linearGradient id="${id}-wood" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#8a5a34"/><stop offset="1" stop-color="#4f3019"/>` +
    `</linearGradient>` +
    `<linearGradient id="${id}-felt" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#5f5f5c"/><stop offset=".6" stop-color="#83837f"/>` +
    `<stop offset="1" stop-color="#b9b8b1"/>` +
    `</linearGradient>` +
    // Felt pad, then the wooden block's front and top faces.
    `<rect x="0" y="13" width="84" height="21" rx="5" fill="url(#${id}-felt)"/>` +
    specks +
    `<rect x="2" y="4" width="80" height="12" rx="3" fill="url(#${id}-wood)"/>` +
    `<path fill="#a8774b" d="M5 .5H79Q81.5 .8 82 6H2Q2.5 .8 5 .5Z"/>` +
    `<path fill="none" stroke="#3b2312" stroke-opacity=".45" stroke-width=".7" d="M9 3Q30 2 52 3.4T76 2.8M8 10Q34 11.4 58 9.8T78 10.6"/>` +
    `<path fill="none" stroke="#000" stroke-opacity=".35" d="M3 15.6H81"/>` +
    `</svg>`;
  return block;
}

export function createEraser(
  board: HTMLElement,
  animate: Animate,
  chalk: ReturnType<typeof createChalk>,
) {
  const block = createBlock();
  board.append(block);
  // Fading and scaling happen on the drawing, so they don't disturb the block's position.
  const face = block.firstElementChild as SVGSVGElement;
  const smears = new Set<HTMLCanvasElement>();
  // Fades for smears whose wipe is still going.
  const unfaded = new Set<() => void>();
  let size = SIZE;

  const run = (el: Element, keyframes: Keyframe[] | null, options: KeyframeAnimationOptions) =>
    animate(el, keyframes, options).done;

  function put({ x, y, angle }: Pose) {
    block.style.transform = `translate(${x - size.width / 2}px, ${y - size.height / 2}px) rotate(${angle}deg)`;
  }

  // Back-and-forth passes from top to bottom, in the equation's own frame (px from its top left).
  function plan(width: number, height: number) {
    let top = size.height / 2 - WIPE_PAD;
    let bottom = height + WIPE_PAD - size.height / 2;
    if (bottom - top < 6) {
      top = height / 2 - 3;
      bottom = height / 2 + 3;
    }
    const passes = Math.max(2, Math.ceil((bottom - top) / (size.height * ROW_STEP)) + 1);
    const rows = Array.from({ length: passes }, (_, i) => top + ((bottom - top) * i) / (passes - 1));
    const reach = Math.max(MIN_REACH, (width - size.width) / 2 + WIPE_PAD);
    // Each turn overshoots a little differently; the first entry is where it starts.
    const ends = Array.from(
      { length: passes + 1 },
      (_, i) => width / 2 + (i % 2 ? 1 : -1) * (reach + between(0, 4)),
    );
    const bows = rows.map(() => between(-2, 2));

    const at = (t: number): Pose => {
      const u = clamp(t, 0, 1) * passes;
      const i = Math.min(passes - 1, Math.floor(u));
      const f = u - i;
      const eased = 0.75 * (0.5 - 0.5 * Math.cos(Math.PI * f)) + 0.25 * f;
      const drop = i ? (rows[i - 1] - rows[i]) * (1 - smooth(f / 0.3)) : 0;
      return {
        x: ends[i] + (ends[i + 1] - ends[i]) * eased,
        y: rows[i] + drop + Math.sin(Math.PI * f) * bows[i],
        angle: (i % 2 ? -1 : 1) * Math.sin(Math.PI * f) * WOBBLE_DEG + Math.sin(u * 7),
      };
    };
    const duration = clamp(
      500 + passes * reach * 0.9 + height * 4,
      MIN_WIPE_MS,
      MAX_WIPE_MS,
    );
    return { at, passes, duration };
  }

  // A local pose, seen on the board.
  function onBoard(target: Wipeable, local: Pose): Pose {
    const { left, top, width, height } = boxOf(target);
    const offset = rotate(local.x - width / 2, local.y - height / 2, target.tilt);
    return {
      x: left + width / 2 + offset.x,
      y: top + height / 2 + offset.y,
      angle: target.tilt + local.angle,
    };
  }

  // Hides the chalk wherever black is painted into the returned path (in viewBox units).
  function maskOf({ svg }: Wipeable): SVGPathElement {
    const id = `wipe-${Math.random().toString(36).slice(2, 10)}`;
    const box = svg.viewBox.baseVal;
    const region = {
      x: String(box.x - 3000),
      y: String(box.y - 3000),
      width: String(box.width + 6000),
      height: String(box.height + 6000),
    };
    const create = (name: string, attributes: Record<string, string>) => {
      const node = document.createElementNS(SVG_NS, name);
      Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
      return node;
    };
    const group = create('g', { mask: `url(#${id})` });
    group.append(...Array.from(svg.childNodes));
    const mask = create('mask', { id, maskUnits: 'userSpaceOnUse', ...region });
    const path = create('path', { fill: '#000' }) as SVGPathElement;
    mask.append(create('rect', { fill: '#fff', ...region }), path);
    svg.append(mask, group);
    return path;
  }

  function createSmear(target: Wipeable, fadeMs?: number) {
    const { left, top, width, height } = boxOf(target);
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const w = width + SMEAR_PAD * 2;
    const h = height + SMEAR_PAD * 2;
    Object.assign(canvas.style, {
      position: 'absolute',
      left: `${left - SMEAR_PAD}px`,
      top: `${top - SMEAR_PAD}px`,
      width: `${w}px`,
      height: `${h}px`,
      transform: `rotate(${target.tilt}deg)`,
      filter: 'blur(1px)',
      pointerEvents: 'none',
    });
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const context = canvas.getContext('2d');
    if (context) {
      context.setTransform(ratio, 0, 0, ratio, SMEAR_PAD * ratio, SMEAR_PAD * ratio);
      context.strokeStyle = '#f4f4ef';
    }
    // Under the equations and the quote.
    board.prepend(canvas);
    smears.add(canvas);

    // Fixed places in the felt, so each streak stays coherent along a pass.
    const streaks = Array.from({ length: STREAKS }, () => ({
      x: between(-0.45, 0.45) * size.width,
      y: between(-0.45, 0.45) * size.height,
      width: between(1, 4),
      alpha: between(0.03, 0.07),
    }));

    const fade = () => {
      unfaded.delete(fade);
      canvas.style.opacity = '0';
      const fading = animate(canvas, [{ opacity: 1 }, { opacity: 0 }], {
        duration: fadeMs ?? between(SMEAR_MIN_MS, SMEAR_MAX_MS),
        easing: 'ease-in',
      });
      fading.animation.id = SMEAR_FADE_ID;
      fading.done.then(
        () => {
          canvas.remove();
          smears.delete(canvas);
        },
        () => {},
      );
    };
    unfaded.add(fade);

    return {
      fade,
      paint(from: Point, to: Point) {
        if (!context) return;
        for (const streak of streaks) {
          context.globalAlpha = streak.alpha;
          context.lineWidth = streak.width;
          context.beginPath();
          context.moveTo(from.x + streak.x, from.y + streak.y);
          context.lineTo(to.x + streak.x, to.y + streak.y);
          context.stroke();
        }
      },
    };
  }

  async function wipe(
    target: Wipeable,
    { at, passes, duration }: ReturnType<typeof plan>,
    speed: number,
    smearFadeMs?: number,
  ) {
    const path = maskOf(target);
    const smear = createSmear(target, smearFadeMs);
    const spacing = board.clientWidth < SMALL_BOARD ? DUST_SPACING_SMALL : DUST_SPACING;
    const samples = passes * SAMPLES_PER_PASS;
    let sample = -1;
    let previous = at(0);
    let travelled = 0;
    let shape = '';

    // Adds the eraser's footprint at a pose to the mask.
    const stamp = ({ x, y, angle }: Pose) => {
      const box = target.svg.viewBox.baseVal;
      const unit = box.width / boxOf(target).width;
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([sx, sy]) => {
        const corner = rotate((sx * size.width) / 2, (sy * size.height) / 2, angle);
        return `${(box.x + (x + corner.x) * unit).toFixed(0)} ${(box.y + (y + corner.y) * unit).toFixed(0)}`;
      });
      shape += `M${corners.join('L')}Z`;
    };

    // Chalk powder off the trailing edge.
    const shed = (pose: Pose, direction: number) => {
      const edge = rotate(
        (-direction * size.width) / 2,
        between(-0.5, 0.5) * size.height,
        pose.angle,
      );
      const away = rotate(-direction * between(0.01, 0.07), between(-0.05, 0.03), target.tilt);
      chalk.puff(onBoard(target, { ...pose, x: pose.x + edge.x, y: pose.y + edge.y }), away.x, away.y);
    };

    const update = (progress: number) => {
      const reached = Math.floor(progress * samples);
      while (sample < reached) {
        const pose = at(++sample / samples);
        stamp(pose);
        smear.paint(previous, pose);
        travelled += Math.hypot(pose.x - previous.x, pose.y - previous.y);
        while (travelled >= spacing) {
          travelled -= spacing;
          shed(pose, Math.sign(pose.x - previous.x) || 1);
        }
        previous = pose;
      }
      path.setAttribute('d', shape);
      put(onBoard(target, at(progress)));
    };

    const scrub = animate(board, null, { duration: duration / speed });
    chalk.sweep(scrub.animation, update);
    await scrub.done;
    chalk.finishSweep();
    smear.fade();
  }

  // Arcs, lifted, from where the eraser is to the start of the next equation.
  async function glide(from: Pose, to: () => Pose, speed: number) {
    const distance = Math.hypot(to().x - from.x, to().y - from.y);
    const arc = Math.min(60, distance * 0.2);
    const move = animate(board, null, {
      duration: clamp(260 + distance * 0.35, 280, 520) / speed,
      easing: 'ease-in-out',
    });
    chalk.sweep(move.animation, (t) => {
      const end = to();
      put({
        x: from.x + (end.x - from.x) * t,
        y: Math.max(size.height / 2, from.y + (end.y - from.y) * t - 4 * t * (1 - t) * arc),
        angle: from.angle + (end.angle - from.angle) * t,
      });
    });
    await move.done;
    chalk.finishSweep();
  }

  return {
    /** Wipes the targets one after another; `onWiped` should take each off the board. */
    async erase<T extends Wipeable>(
      targets: T[],
      onWiped: (target: T) => void,
      speed = 1,
      smearFadeMs?: number,
    ) {
      if (!targets.length) return;
      size = board.clientWidth < SMALL_BOARD ? SIZE_SMALL : SIZE;
      block.style.width = `${size.width}px`;
      block.style.height = `${size.height}px`;

      let last: Pose | null = null;
      for (const target of targets) {
        const { width, height } = boxOf(target);
        const next = plan(width, height);
        const start = () => onBoard(target, next.at(0));
        if (last) {
          await glide(last, start, speed);
        } else {
          put(start());
          block.style.display = 'block';
          await run(
            face,
            [
              { opacity: 0, transform: 'scale(1.35)' },
              { opacity: 1, transform: 'scale(1)' },
            ],
            { duration: APPEAR_MS / speed, easing: 'ease-out' },
          );
        }
        await wipe(target, next, speed, smearFadeMs);
        last = onBoard(target, next.at(1));
        onWiped(target);
      }

      face.style.opacity = '0';
      await run(
        face,
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(1.2)' },
        ],
        { duration: LEAVE_MS / speed, easing: 'ease-in' },
      );
      block.style.display = 'none';
      face.style.opacity = '';
    },

    // Takes the eraser away mid-wipe, once the caller has cancelled its animations.
    // The smears stay and fade as usual.
    halt() {
      block.style.display = 'none';
      face.style.opacity = '';
      unfaded.forEach((fade) => fade());
    },

    // Animations are cancelled by the caller; this clears what they left behind.
    reset() {
      block.style.display = 'none';
      face.style.opacity = '';
      unfaded.clear();
      smears.forEach((canvas) => canvas.remove());
      smears.clear();
    },

    destroy() {
      this.reset();
      block.remove();
    },
  };
}
