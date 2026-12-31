// The chalk sticks and their dust, driven imperatively in board CSS pixels.
// Any number of sticks share one dust canvas and one animation frame loop.

export type Point = { x: number; y: number };

const TILT_DEG = 38;
const LIFT_PX = 2.5; // Per axis, up and to the right: about 3.5px off the line.
const JUMP_PX = 30; // A larger step in one frame is a new subpath, not a stroke.

const SMALL_BOARD = 640;
const MAX_PARTICLES = 450;
const MAX_PARTICLES_SMALL = 200;
const DRIFT_SHARE = 0.2; // Of the eraser's dust: hangs in the air and falls slowly.
const SPECK_SHARE = 0.2;
const SPECK_MS = 3000;
const GRAVITY = 0.00025; // px/ms²
const DRAG_MS = 220;

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  age: number;
  life: number;
  // Specks settle at this height; flying dust has none.
  floor: number | null;
  // Share of normal gravity; 1 if omitted.
  weight?: number;
};

// Something else moved by this loop (the eraser).
type Sweeper = { animation: Animation; update: (progress: number) => void };

type Follower = {
  animation: Animation;
  drawing: boolean;
  // The longest step in one frame that still counts as the same stroke.
  jump?: number;
  at: (progress: number) => Point & { lift: number };
};

export type ChalkStick = {
  /** The contact point, before the lift offset. Null until the chalk first appears. */
  readonly tip: Point | null;
  /** Positioned by the loop; safe to fade. */
  element: HTMLDivElement;
  /** The drawing inside `element`; safe to transform. */
  face: SVGSVGElement;
  /** Shows the stick lifted just off `point`. */
  place: (point: Point) => void;
  /** Lifted move to `to`; `arc` bows the path upwards by that many pixels. */
  travel: (animation: Animation, to: () => Point, arc?: number) => void;
  /**
   * Touches down at pointAt(0) with a puff, then stays on the point being stroked.
   * Pass a larger `jump` for strokes that move fast enough to look like a new subpath.
   */
  draw: (animation: Animation, pointAt: (progress: number) => Point, jump?: number) => void;
  lift: (animation: Animation) => void;
  /** Call when an awaited animation ends, which can be before the frame that would show it. */
  finish: () => void;
  /** Stays where it is, for when the animation it follows has been cancelled. */
  halt: () => void;
  remove: () => void;
};

const between = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const progressOf = (animation: Animation) =>
  animation.playState === 'finished' ? 1 : (animation.effect?.getComputedTiming().progress ?? 0);

function createStickElement(): HTMLDivElement {
  const id = `chalk-${Math.random().toString(36).slice(2, 8)}`;
  const stick = document.createElement('div');
  stick.setAttribute('aria-hidden', 'true');
  Object.assign(stick.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    zIndex: '2',
    display: 'none',
    pointerEvents: 'none',
    // The writing tip is the bottom centre, so translate and rotate both anchor there.
    transformOrigin: '50% 100%',
    filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.6))',
    willChange: 'transform',
  });
  stick.innerHTML =
    `<svg width="100%" height="100%" viewBox="0 0 9 46" preserveAspectRatio="none" style="display:block;overflow:visible;transform-origin:50% 100%">` +
    `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">` +
    `<stop offset="0" stop-color="#c4c1b6"/><stop offset=".35" stop-color="#f2f0e8"/>` +
    `<stop offset=".55" stop-color="#fffdf6"/><stop offset="1" stop-color="#cfccc1"/>` +
    `</linearGradient>` +
    `<path fill="url(#${id})" d="M.3 2Q.6.4 2.4.7L6.8.3Q8.6.5 8.8 2.2V41.5Q8.4 45.2 4.5 46Q1 45.6.2 42Z"/>` +
    `<path fill="#8d897c" fill-opacity=".22" d="M.25 12.5Q4.5 13.6 8.8 12.5V15Q4.5 16.1.25 15Z"/>` +
    `<path fill="#8d897c" fill-opacity=".3" d="M2 22h.9v.9H2zM6 29h.8v1.4H6zM3.4 35h.7v.7h-.7zM5.2 6h.8v.8h-.8zM2.6 41h1v.8h-1z"/>` +
    `<path fill="#aaa699" fill-opacity=".45" d="M.6 42.4Q4.2 40.8 8.4 41.8Q7.8 45 4.5 46Q1.4 45.6.6 42.4Z"/>` +
    `</svg>`;
  return stick;
}

export function createChalk(board: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: '100%',
    height: '100%',
    zIndex: '1',
    pointerEvents: 'none',
  });
  const context = canvas.getContext('2d');
  board.append(canvas);

  let width = 0;
  let height = 0;
  let stickW = 9;
  let stickH = 46;
  let sweeper: Sweeper | null = null;
  let particles: Particle[] = [];
  let paused = false;
  let frame = 0;
  let last = 0;

  const small = () => width < SMALL_BOARD;

  function add(particle: Particle) {
    if (particles.length >= (small() ? MAX_PARTICLES_SMALL : MAX_PARTICLES)) particles.shift();
    particles.push(particle);
  }

  function emit({ x, y }: Point) {
    const r = between(0.5, 1.8);
    if (Math.random() < SPECK_SHARE) {
      add({
        x: x + between(-2, 2),
        y,
        vx: 0,
        vy: between(0.015, 0.03),
        r: Math.min(r, 1.2),
        alpha: 0.12,
        age: 0,
        life: SPECK_MS * between(0.85, 1.15),
        floor: y + between(2, 7),
      });
      return;
    }
    const angle = between(0, Math.PI * 2);
    const speed = between(0.01, 0.06);
    add({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.025,
      r,
      alpha: between(0.35, 0.85),
      age: 0,
      life: between(450, 1100),
      floor: null,
    });
  }

  function createStick() {
    const element = createStickElement();
    const face = element.firstElementChild as SVGSVGElement;
    let tip: Point | null = null;
    let lift = 1;
    let follower: Follower | null = null;
    let travelled = 0;
    let spacing = 3;
    // Keeps sticks that draw together from shaking in step.
    const phase = between(0, 1000);

    function position(wobble = 0) {
      if (!tip) return;
      let x = tip.x + LIFT_PX * lift;
      let y = tip.y - LIFT_PX * lift;
      // Off the line, keep the whole stick on the board; on it, the tip stays exact.
      const rad = (TILT_DEG * Math.PI) / 180;
      x += (Math.min(x, width - stickH * Math.sin(rad) - stickW) - x) * lift;
      y += (Math.max(y, stickH * Math.cos(rad) + stickW / 2) - y) * lift;
      x = clamp(x, 0, width);
      y = clamp(y, 0, height);
      element.style.transform = `translate(${x - stickW / 2}px, ${y - stickH}px) rotate(${TILT_DEG + wobble}deg)`;
    }

    // Applies the follower's current progress; drawing sheds dust along the way.
    function step(progress: number) {
      if (!follower) return;
      const next = follower.at(progress);
      const previous = tip;
      tip = { x: next.x, y: next.y };
      lift = next.lift;
      if (!follower.drawing || !previous) return;
      const distance = Math.hypot(tip.x - previous.x, tip.y - previous.y);
      if (distance > (follower.jump ?? JUMP_PX)) return;
      travelled += distance;
      while (travelled >= spacing) {
        travelled -= spacing;
        // Spread along the segment so fast strokes don't leave clumps.
        const back = distance ? Math.min(1, travelled / distance) : 0;
        emit({ x: tip.x - (tip.x - previous.x) * back, y: tip.y - (tip.y - previous.y) * back });
        spacing = between(2, 4);
      }
    }

    function follow(next: Follower) {
      follower = next;
      element.style.display = 'block';
      position();
      kick();
    }

    const handle: ChalkStick = {
      get tip() {
        return tip;
      },
      element,
      face,

      place(point) {
        tip = point;
        lift = 1;
        follower = null;
        element.style.display = 'block';
        position();
      },

      travel(animation, to, arc = 0) {
        const target = to();
        const from = tip ?? target;
        const startLift = lift;
        tip = from;
        follow({
          animation,
          drawing: false,
          at: (t) => {
            const end = to();
            const bow = 4 * t * (1 - t) * arc;
            return {
              x: from.x + (end.x - from.x) * t,
              y: Math.max(0, from.y + (end.y - from.y) * t - bow),
              lift: Math.min(1, Math.max(startLift, t * 3), (1 - t) * 3),
            };
          },
        });
      },

      draw(animation, pointAt, jump) {
        tip = pointAt(0);
        lift = 0;
        for (let i = Math.round(between(6, 12)); i > 0; i--) emit(tip);
        follow({ animation, drawing: true, jump, at: (t) => ({ ...pointAt(t), lift: 0 }) });
      },

      lift(animation) {
        if (!tip) return;
        const at = tip;
        const startLift = lift;
        follow({ animation, drawing: false, at: (t) => ({ ...at, lift: startLift + (1 - startLift) * t }) });
      },

      finish() {
        step(1);
        follower = null;
        position();
        kick();
      },

      halt() {
        follower = null;
        position();
      },

      remove() {
        follower = null;
        element.remove();
        sticks.delete(stick);
      },
    };

    const stick = {
      handle,
      busy: () => follower !== null,
      resize() {
        element.style.width = `${stickW}px`;
        element.style.height = `${stickH}px`;
        position();
      },
      tick(now: number) {
        if (!follower) return;
        const { animation, drawing } = follower;
        const finished = animation.playState === 'finished';
        step(progressOf(animation));
        const time = now + phase;
        const wobble = drawing ? Math.sin(time / 45) + Math.sin(time / 110) * 0.5 : 0;
        if (finished) follower = null;
        position(wobble);
      },
    };
    return stick;
  }

  const sticks = new Set<ReturnType<typeof createStick>>();

  const active = () =>
    sweeper !== null || particles.length > 0 || Array.from(sticks).some((stick) => stick.busy());

  function render(dt: number) {
    if (!context) return;
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#f4f4ef';
    const drag = Math.exp(-dt / DRAG_MS);
    particles = particles.filter((p) => {
      p.age += dt;
      if (p.age >= p.life) return false;
      if (p.floor === null) {
        p.vx *= drag;
        p.vy = p.vy * drag + GRAVITY * (p.weight ?? 1) * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.floor !== null && p.y >= p.floor) {
        p.y = p.floor;
        p.vy = 0;
      }
      const t = p.age / p.life;
      context.globalAlpha = p.alpha * (p.floor === null ? 1 - t * t : 1 - t);
      context.beginPath();
      context.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      context.fill();
      return true;
    });
    context.globalAlpha = 1;
  }

  function tick(now: number) {
    frame = 0;
    const dt = last ? Math.min(50, now - last) : 16;
    last = now;
    sticks.forEach((stick) => stick.tick(now));
    if (sweeper) {
      const { animation, update } = sweeper;
      const finished = animation.playState === 'finished';
      update(progressOf(animation));
      if (finished) sweeper = null;
    }
    render(dt);
    if (active()) kick();
    else last = 0;
  }

  function kick() {
    if (!frame && !paused) frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }

  function removeSticks() {
    sticks.forEach((stick) => stick.handle.remove());
  }

  return {
    /** A new stick, hidden until it is placed or first moved. */
    addStick(): ChalkStick {
      const stick = createStick();
      sticks.add(stick);
      stick.resize();
      board.append(stick.handle.element);
      return stick.handle;
    },

    // Calls `update` with the animation's progress on every frame.
    sweep(animation: Animation, update: (progress: number) => void) {
      sweeper = { animation, update };
      update(0);
      kick();
    },

    // Like a stick's finish(), for a sweep.
    finishSweep() {
      sweeper?.update(1);
      sweeper = null;
      kick();
    },

    // One grain of the fine powder an eraser throws off; velocity is in px/ms.
    puff({ x, y }: Point, vx: number, vy: number) {
      const drifts = Math.random() < DRIFT_SHARE;
      add({
        x,
        y,
        vx,
        vy,
        r: between(0.4, 1.4),
        alpha: between(0.3, 0.8),
        age: 0,
        life: drifts ? between(1200, 1600) : between(600, 1200),
        floor: null,
        weight: drifts ? 0.3 : 1,
      });
    },

    resize(nextWidth: number, nextHeight: number) {
      width = nextWidth;
      height = nextHeight;
      stickW = small() ? 7 : 9;
      stickH = small() ? 34 : 46;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context?.setTransform(ratio, 0, 0, ratio, 0, 0);
      sticks.forEach((stick) => stick.resize());
      // Resizing wiped the canvas.
      if (particles.length) kick();
    },

    setPaused(value: boolean) {
      paused = value;
      if (paused) stop();
      else if (active()) kick();
    },

    // Stops every stick and sweep where it is, leaving the dust to settle. Returns the sticks.
    halt(): ChalkStick[] {
      sweeper = null;
      return Array.from(sticks, ({ handle }) => {
        handle.halt();
        return handle;
      });
    },

    // Clears the board of dust and removes every stick.
    reset() {
      stop();
      removeSticks();
      sweeper = null;
      particles = [];
      context?.clearRect(0, 0, width, height);
    },

    destroy() {
      stop();
      removeSticks();
      canvas.remove();
    },
  };
}
