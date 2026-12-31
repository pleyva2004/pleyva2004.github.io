// Random, non-overlapping spots for a round of equations, in board CSS pixels.

const ATTEMPTS = 300;
const SIZE_JITTER = 0.08;
const MAX_TILT_DEG = 1.5;
const SHRINK = 0.9;
const MIN_SHRINK = 0.7; // Of the equation's own base size.
const MIN_FONT_PX = 14;

export type Spot = {
  /** The untilted element's box. */
  left: number;
  top: number;
  width: number;
  height: number;
  tilt: number;
};

type Size = { width: number; height: number };
type Rect = { left: number; top: number; right: number; bottom: number };

export type PlacementOptions = {
  board: Size;
  /** The circle's bounding box, centred on the board. */
  circle: { halfWidth: number; halfHeight: number };
  fontPx: number;
  margin: number; // Kept clear along the board's edges.
  gap: number; // Kept clear around each equation and around the circle.
};

const random = (spread: number) => (Math.random() * 2 - 1) * spread;

const intersects = (a: Rect, b: Rect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** `sizes` are in em. The result lines up with them; null means it did not fit. */
export function placeRound(sizes: Size[], options: PlacementOptions): (Spot | null)[] {
  const { board, circle, fontPx, margin, gap } = options;
  const taken: Rect[] = [
    {
      left: board.width / 2 - circle.halfWidth - gap,
      top: board.height / 2 - circle.halfHeight - gap,
      right: board.width / 2 + circle.halfWidth + gap,
      bottom: board.height / 2 + circle.halfHeight + gap,
    },
  ];
  const spots: (Spot | null)[] = sizes.map(() => null);

  // Largest first: the small ones can still squeeze into what is left.
  const order = sizes
    .map((_, i) => i)
    .sort((a, b) => sizes[b].width * sizes[b].height - sizes[a].width * sizes[a].height);

  for (const i of order) {
    const tilt = random(MAX_TILT_DEG);
    const rad = (Math.abs(tilt) * Math.PI) / 180;
    // Size of the tilted box, per px of font size.
    const unitW = sizes[i].width * Math.cos(rad) + sizes[i].height * Math.sin(rad);
    const unitH = sizes[i].width * Math.sin(rad) + sizes[i].height * Math.cos(rad);
    const base = fontPx * (1 + random(SIZE_JITTER));
    const floor = Math.max(MIN_FONT_PX, base * MIN_SHRINK);
    const widest = (board.width - margin * 2) / unitW;

    for (let px = Math.min(base, widest); px >= MIN_FONT_PX && !spots[i]; px *= SHRINK) {
      const w = unitW * px;
      const h = unitH * px;
      const slackX = Math.max(0, board.width - margin * 2 - w);
      const slackY = board.height - margin * 2 - h;
      for (let attempt = 0; slackY >= 0 && attempt < ATTEMPTS; attempt++) {
        const x = margin + Math.random() * slackX;
        const y = margin + Math.random() * slackY;
        const padded = { left: x - gap, top: y - gap, right: x + w + gap, bottom: y + h + gap };
        if (taken.some((rect) => intersects(padded, rect))) continue;
        taken.push({ left: x, top: y, right: x + w, bottom: y + h });
        const width = sizes[i].width * px;
        const height = sizes[i].height * px;
        spots[i] = { left: x + (w - width) / 2, top: y + (h - height) / 2, width, height, tilt };
        break;
      }
      if (px * SHRINK < floor) break;
    }
  }
  return spots;
}
