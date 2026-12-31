// Scattered, non-overlapping spots for a round of equations, in board CSS pixels.

const ATTEMPTS = 600;
const CANDIDATES = 60; // Valid spots to compare before choosing.
const TOP_PICKS = 3; // Chosen among the best few, so layouts still vary.
const SIZE_JITTER = 0.08;
const MAX_TILT_DEG = 1.5;
const SHRINK = 0.9;
const MIN_SHRINK = 0.7; // Of the equation's own base size.
const MIN_FONT_PX = 14;
const SPACING_STEPS = [1, 0.75]; // Full spacing first, relaxed only if nothing fits.

// Score terms. Distances are shares of the board's shorter side.
const CLEARANCE_WEIGHT = 1;
const EDGE_WEIGHT = 0.25;
const STACK_PENALTY = 0.35; // For a column, and for a row.
const ALIGN_PENALTY = 0.15; // For each near-equal edge or center.
const OVERLAP_SHARE = 0.4; // Of the smaller extent.
const NEAR_SPACINGS = 2.5; // Closer than this many spacings, a column or row reads as one.
const ALIGN_PX = 12;

// Phones: most equations overlap horizontally, so vertical neighbours are forced out of line.
const PHONE_WIDTH = 640; // Boards narrower than this.
const STAGGER_REACH = 3; // Full spacings; vertically closer than this counts as neighbours.
const STAGGER_CENTER_PX = 56;
const STAGGER_CENTER_SHARE = 0.16; // Of the board's width, if that is more.
const STAGGER_EDGE_PX = 40;
const HUG_CHANCE = 0.7; // Of candidates starting against the left or right margin.
const HUG_INSET_PX = 30;
const ALTERNATE_BONUS = 0.2;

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
  gap: number; // Twice this is kept clear around the circle.
  /** Between equations: `minPx`, or `share` of the board's shorter side if that is more. */
  spacing: { minPx: number; share: number };
};

const random = (spread: number) => (Math.random() * 2 - 1) * spread;

const intersects = (a: Rect, b: Rect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// Edge to edge along each axis; negative where the extents overlap.
const apartX = (a: Rect, b: Rect) => Math.max(a.left - b.right, b.left - a.right);
const apartY = (a: Rect, b: Rect) => Math.max(a.top - b.bottom, b.top - a.bottom);
const distance = (a: Rect, b: Rect) =>
  Math.hypot(Math.max(0, apartX(a, b)), Math.max(0, apartY(a, b)));

const near = (a: number, b: number) => Math.abs(a - b) <= ALIGN_PX;

// How much two boxes look like they were lined up on purpose.
function orderPenalty(a: Rect, b: Rect, nearPx: number): number {
  const x = apartX(a, b);
  const y = apartY(a, b);
  const narrower = Math.min(a.right - a.left, b.right - b.left);
  const shorter = Math.min(a.bottom - a.top, b.bottom - b.top);
  const column = -x > narrower * OVERLAP_SHARE && y < nearPx;
  const row = -y > shorter * OVERLAP_SHARE && x < nearPx;
  const aligned = [
    near(a.left, b.left),
    near(a.left + a.right, b.left + b.right),
    near(a.top + a.bottom, b.top + b.bottom),
    near(a.bottom, b.bottom),
  ].filter(Boolean).length;
  return (Number(column) + Number(row)) * STACK_PENALTY + aligned * ALIGN_PENALTY;
}

/** `sizes` are in em. The result lines up with them; null means it did not fit. */
export function placeRound(sizes: Size[], options: PlacementOptions): (Spot | null)[] {
  const { board, circle, fontPx, margin, gap, spacing } = options;
  const shortSide = Math.min(board.width, board.height);
  const fullSpacing = Math.max(spacing.minPx, shortSide * spacing.share);
  const ring = {
    left: board.width / 2 - circle.halfWidth,
    top: board.height / 2 - circle.halfHeight,
    right: board.width / 2 + circle.halfWidth,
    bottom: board.height / 2 + circle.halfHeight,
  };
  const keepOut = {
    left: ring.left - gap * 2,
    top: ring.top - gap * 2,
    right: ring.right + gap * 2,
    bottom: ring.bottom + gap * 2,
  };
  const taken: Rect[] = [];
  const spots: (Spot | null)[] = sizes.map(() => null);
  const phone = board.width < PHONE_WIDTH;
  const staggerPx = Math.max(STAGGER_CENTER_PX, board.width * STAGGER_CENTER_SHARE);

  // Too close to reading as stacked one above the other.
  const stacked = (a: Rect, b: Rect) =>
    apartX(a, b) < 0 &&
    apartY(a, b) < fullSpacing * STAGGER_REACH &&
    (Math.abs(a.left + a.right - b.left - b.right) / 2 < staggerPx ||
      Math.abs(a.left - b.left) < STAGGER_EDGE_PX ||
      Math.abs(a.right - b.right) < STAGGER_EDGE_PX);

  // Which half of the board the box leans to: -1, 0 or 1.
  const side = (rect: Rect) => Math.sign(rect.left + rect.right - board.width);

  function alternates(rect: Rect): boolean {
    if (!taken.length) return false;
    const nearest = taken.reduce((a, b) => (apartY(rect, b) < apartY(rect, a) ? b : a));
    return side(rect) * side(nearest) < 0;
  }

  function randomLeft(slackX: number): number {
    if (!phone || Math.random() >= HUG_CHANCE) return margin + Math.random() * slackX;
    const inset = Math.random() * Math.min(HUG_INSET_PX, slackX);
    return margin + (Math.random() < 0.5 ? inset : slackX - inset);
  }

  function score(rect: Rect): number {
    const clearance = Math.min(...[ring, ...taken].map((other) => distance(rect, other)));
    const edge = Math.min(
      rect.left - margin,
      rect.top - margin,
      board.width - margin - rect.right,
      board.height - margin - rect.bottom,
    );
    const penalty = taken.reduce(
      (sum, other) => sum + orderPenalty(rect, other, fullSpacing * NEAR_SPACINGS),
      // Centred on the quote reads as a column too.
      near((rect.left + rect.right) / 2, board.width / 2) ? ALIGN_PENALTY : 0,
    );
    return (
      (clearance * CLEARANCE_WEIGHT + Math.min(edge, fullSpacing) * EDGE_WEIGHT) / shortSide -
      penalty +
      (phone && alternates(rect) ? ALTERNATE_BONUS : 0)
    );
  }

  // One of the best of many valid spots for a box of this size, or null if there is none.
  function findSpot(w: number, h: number, apart: number): Rect | null {
    const slackX = Math.max(0, board.width - margin * 2 - w);
    const slackY = board.height - margin * 2 - h;
    if (slackY < 0) return null;
    const found: { rect: Rect; score: number }[] = [];
    for (let attempt = 0; attempt < ATTEMPTS && found.length < CANDIDATES; attempt++) {
      const left = randomLeft(slackX);
      const top = margin + Math.random() * slackY;
      const rect = { left, top, right: left + w, bottom: top + h };
      if (intersects(rect, keepOut)) continue;
      if (taken.some((other) => distance(rect, other) < apart)) continue;
      if (phone && taken.some((other) => stacked(rect, other))) continue;
      found.push({ rect, score: score(rect) });
    }
    found.sort((a, b) => b.score - a.score);
    const best = found.slice(0, TOP_PICKS);
    return best.length ? best[Math.floor(Math.random() * best.length)].rect : null;
  }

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

    for (const step of SPACING_STEPS) {
      for (let px = Math.min(base, widest); px >= MIN_FONT_PX && !spots[i]; px *= SHRINK) {
        const w = unitW * px;
        const h = unitH * px;
        const rect = findSpot(w, h, fullSpacing * step);
        if (rect) {
          taken.push(rect);
          const width = sizes[i].width * px;
          const height = sizes[i].height * px;
          spots[i] = {
            left: rect.left + (w - width) / 2,
            top: rect.top + (h - height) / 2,
            width,
            height,
            tilt,
          };
        }
        if (px * SHRINK < floor) break;
      }
      if (spots[i]) break;
    }
  }
  return spots;
}
