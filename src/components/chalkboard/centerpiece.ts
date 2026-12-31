// Geometry of the centre quote and the hand-drawn circle around it, in board CSS pixels.
import type { Point } from './chalk';

const SECOND_LINE_SCALE = 0.9;
const LINE_GAP_EM = 1.5; // Baseline to baseline.
const ASCENT_EM = 0.7;
const DESCENT_EM = 0.15;

const PAD_X_EM = 0.75; // Minimum; more is added when the corners of the text need it.
const PAD_Y_EM = 0.85;
// Slightly squarer than a true ellipse (2), so it clears the text corners without ballooning.
const EXPONENT = 2.5;
const TILT = (-2 * Math.PI) / 180;
const START = (210 * Math.PI) / 180; // 10 o'clock, with y pointing down.
const TURNS = 1.08;
const SEGMENTS = 140;
const STROKE_EM = 0.075;
const MIN_STROKE = 1.6;
// Extra breathing room around the quote. Applied after fitting, so the text keeps its size.
const CIRCLE_GROW = 1.05;

/** A line's viewBox, in MathJax units (1000 = 1em, baseline at y = 0). */
export type LineBox = { y: number; width: number; height: number };

export type Centerpiece = {
  lines: { left: number; top: number; width: number; height: number }[];
  path: string;
  strokeWidth: number;
  /** Half the size of the circle's bounding box, which is centred on the board. */
  halfWidth: number;
  halfHeight: number;
};

export function layoutCenterpiece(
  boxes: LineBox[],
  boardW: number,
  boardH: number,
  textPx: number,
  margin: number,
  // Two fixed values in [0, 2π), so a resize redraws the same hand.
  phases: [number, number],
): Centerpiece {
  const sizes = boxes.map((_, i) => textPx * (i ? SECOND_LINE_SCALE : 1));
  const last = sizes.length - 1;
  const blockH = ASCENT_EM * textPx + LINE_GAP_EM * textPx * last + DESCENT_EM * sizes[last];
  const baselines = boxes.map((_, i) => -blockH / 2 + textPx * (ASCENT_EM + LINE_GAP_EM * i));
  const widths = boxes.map((box, i) => (box.width / 1000) * sizes[i]);

  const ry = blockH / 2 + PAD_Y_EM * textPx;
  let rx = Math.max(...widths) / 2 + PAD_X_EM * textPx;
  // Widen until every line's corners, seen in the tilted ellipse's frame, are inside.
  widths.forEach((width, i) => {
    for (const x of [-width / 2, width / 2]) {
      for (const y of [baselines[i] - ASCENT_EM * sizes[i], baselines[i] + 0.1 * sizes[i]]) {
        const u = x * Math.cos(TILT) + y * Math.sin(TILT);
        const v = y * Math.cos(TILT) - x * Math.sin(TILT);
        const reach = Math.min(0.9, (Math.abs(v) + 0.08 * textPx) / ry);
        rx = Math.max(rx, (Math.abs(u) + 0.15 * textPx) / (1 - reach ** EXPONENT) ** (1 / EXPONENT));
      }
    }
  });

  const curve = (value: number) => Math.sign(value) * Math.abs(value) ** (2 / EXPONENT);
  const points: Point[] = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const progress = i / SEGMENTS;
    const turn = progress * TURNS * Math.PI * 2;
    const angle = START + turn;
    // Low-frequency wobble, plus an outward drift so the overshoot misses the start.
    const radius =
      1 +
      0.018 * Math.sin(1.7 * turn + phases[0]) +
      0.01 * Math.sin(3.1 * turn + phases[1]) +
      0.035 * (progress - 0.5);
    const u = rx * radius * curve(Math.cos(angle));
    const v = ry * radius * curve(Math.sin(angle));
    return {
      x: u * Math.cos(TILT) - v * Math.sin(TILT),
      y: u * Math.sin(TILT) + v * Math.cos(TILT),
    };
  });

  const reachX = Math.max(...points.map((p) => Math.abs(p.x)));
  const reachY = Math.max(...points.map((p) => Math.abs(p.y)));
  // Everything scales linearly with the text, so one factor fits it to the board.
  const scale = Math.max(
    0,
    Math.min(1, (boardW / 2 - margin) / reachX, (boardH * 0.23) / reachY),
  );
  const strokeWidth = Math.max(MIN_STROKE, textPx * scale * STROKE_EM);

  return {
    lines: boxes.map((box, i) => {
      const unit = (sizes[i] * scale) / 1000;
      const width = box.width * unit;
      return {
        left: (boardW - width) / 2,
        top: boardH / 2 + baselines[i] * scale + box.y * unit,
        width,
        height: box.height * unit,
      };
    }),
    path: points
      .map((p, i) => {
        const x = boardW / 2 + p.x * scale * CIRCLE_GROW;
        const y = boardH / 2 + p.y * scale * CIRCLE_GROW;
        return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
      })
      .join(''),
    strokeWidth,
    halfWidth: reachX * scale * CIRCLE_GROW + strokeWidth,
    halfHeight: reachY * scale * CIRCLE_GROW + strokeWidth,
  };
}
