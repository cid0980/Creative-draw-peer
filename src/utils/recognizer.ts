import type { ShapeVariant, StrokePoint } from '../types';

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export function getStrokeBounds(points: StrokePoint[]): BoundingBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);

  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

function getPathLength(points: StrokePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

function rdpSimplify(
  points: Array<{ x: number; y: number }>,
  epsilon: number
): Array<{ x: number; y: number }> {
  if (points.length <= 2) return points;

  let maxDist = 0;
  let index = 0;
  const start = points[0];
  const end = points[points.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lenSq = dx * dx + dy * dy;

  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    let dist: number;
    if (lenSq === 0) {
      dist = Math.hypot(p.x - start.x, p.y - start.y);
    } else {
      const t = Math.max(0, Math.min(1, ((p.x - start.x) * dx + (p.y - start.y) * dy) / lenSq));
      dist = Math.hypot(p.x - (start.x + t * dx), p.y - (start.y + t * dy));
    }
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, index + 1), epsilon);
    const right = rdpSimplify(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [start, end];
}

export type RecognizedShapeResult =
  | {
      kind: 'shape';
      variant: ShapeVariant;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    };

/**
 * Recognizes closed geometric shapes (circle, ellipse, triangle, rectangle, diamond)
 * or clean straight lines from a single freehand stroke.
 */
export function recognizeAutoShape(
  points: StrokePoint[],
  heldAtEnd: boolean
): RecognizedShapeResult | null {
  if (points.length < 8) return null;

  const box = getStrokeBounds(points);
  const diag = Math.hypot(box.width, box.height);
  if (diag < 28) return null;

  const pathLen = getPathLength(points);
  const first = points[0];
  const last = points[points.length - 1];
  const endDist = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Check for Straight Line (only convert straight line if held at end so normal '1' or '-' writing isn't hijacked)
  if (heldAtEnd && endDist / Math.max(1, pathLen) > 0.92 && diag > 45) {
    return {
      kind: 'line',
      x1: first.x,
      y1: first.y,
      x2: last.x,
      y2: last.y,
    };
  }

  // 2. Check for Closed Loop Shape (Circle, Ellipse, Triangle, Rectangle, Diamond)
  const closureRatio = endDist / diag;
  const maxClosure = heldAtEnd ? 0.36 : 0.24;
  if (closureRatio > maxClosure || box.width < 26 || box.height < 26) {
    return null;
  }

  // Check radial variance from normalized ellipse to detect Circle / Ellipse
  const rx = box.width / 2;
  const ry = box.height / 2;
  let radialErrorSum = 0;
  for (const p of points) {
    const nx = (p.x - box.centerX) / rx;
    const ny = (p.y - box.centerY) / ry;
    const r = Math.hypot(nx, ny);
    radialErrorSum += Math.abs(r - 1);
  }
  const meanRadialError = radialErrorSum / points.length;

  // Polygon simplification
  const simplified = rdpSimplify(points, diag * 0.075);
  // Count distinct corners (merging closing endpoint if near start)
  const corners = [...simplified];
  if (
    corners.length > 2 &&
    Math.hypot(
      corners[corners.length - 1].x - corners[0].x,
      corners[corners.length - 1].y - corners[0].y
    ) <
      diag * 0.28
  ) {
    corners.pop();
  }

  if (meanRadialError < 0.145 && corners.length >= 5) {
    const aspect = box.width / box.height;
    if (aspect >= 0.76 && aspect <= 1.32) {
      const size = Math.round((box.width + box.height) / 2);
      return {
        kind: 'shape',
        variant: 'circle',
        x: Math.round(box.centerX - size / 2),
        y: Math.round(box.centerY - size / 2),
        width: size,
        height: size,
      };
    }
    return {
      kind: 'shape',
      variant: 'ellipse',
      x: Math.round(box.minX),
      y: Math.round(box.minY),
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
  }

  if (corners.length === 3) {
    return {
      kind: 'shape',
      variant: 'triangle',
      x: Math.round(box.minX),
      y: Math.round(box.minY),
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
  }

  if (corners.length === 4) {
    // Distinguish Axis-Aligned Rectangle vs Diamond (corners near midpoints of bounding box edges)
    let diamondScore = 0;
    for (const c of corners) {
      const nearTopBottomMid =
        Math.abs(c.x - box.centerX) < box.width * 0.28 &&
        (Math.abs(c.y - box.minY) < box.height * 0.25 ||
          Math.abs(c.y - box.maxY) < box.height * 0.25);
      const nearLeftRightMid =
        Math.abs(c.y - box.centerY) < box.height * 0.28 &&
        (Math.abs(c.x - box.minX) < box.width * 0.25 ||
          Math.abs(c.x - box.maxX) < box.width * 0.25);
      if (nearTopBottomMid || nearLeftRightMid) diamondScore++;
    }

    return {
      kind: 'shape',
      variant: diamondScore >= 3 ? 'diamond' : 'rectangle',
      x: Math.round(box.minX),
      y: Math.round(box.minY),
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
  }

  // Fallback if user drew a slightly wobbly circle and held
  if (heldAtEnd && meanRadialError < 0.2) {
    const aspect = box.width / box.height;
    if (aspect >= 0.74 && aspect <= 1.35) {
      const size = Math.round((box.width + box.height) / 2);
      return {
        kind: 'shape',
        variant: 'circle',
        x: Math.round(box.centerX - size / 2),
        y: Math.round(box.centerY - size / 2),
        width: size,
        height: size,
      };
    }
    return {
      kind: 'shape',
      variant: 'ellipse',
      x: Math.round(box.minX),
      y: Math.round(box.minY),
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
  }

  return null;
}

// ============================================================================
// $1 / Multi-Stroke Resampled Point-Cloud Recognizer for Handwritten Digits & Math
// ============================================================================

const NUM_POINTS = 32;

interface Point2D {
  x: number;
  y: number;
}

function resamplePoints(pts: Point2D[], n: number): Point2D[] {
  if (pts.length === 0) return [];
  if (pts.length === 1) return Array.from({ length: n }, () => ({ ...pts[0] }));

  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (totalLen < 1e-5) {
    return Array.from({ length: n }, () => ({ ...pts[0] }));
  }

  const interval = totalLen / (n - 1);
  let D = 0;
  const working = pts.map((p) => ({ ...p }));
  const newPts: Point2D[] = [{ ...working[0] }];

  for (let i = 1; i < working.length; i++) {
    const d = Math.hypot(working[i].x - working[i - 1].x, working[i].y - working[i - 1].y);
    if (D + d >= interval) {
      const qx = working[i - 1].x + ((interval - D) / d) * (working[i].x - working[i - 1].x);
      const qy = working[i - 1].y + ((interval - D) / d) * (working[i].y - working[i - 1].y);
      const q = { x: qx, y: qy };
      newPts.push(q);
      working.splice(i, 0, q);
      D = 0;
    } else {
      D += d;
    }
  }

  while (newPts.length < n) {
    newPts.push({ ...working[working.length - 1] });
  }
  return newPts.slice(0, n);
}

function normalizeGlyphCloud(strokes: Point2D[][]): Point2D[] {
  const flat: Point2D[] = [];
  for (const s of strokes) {
    for (const p of s) flat.push(p);
  }
  const resampled = resamplePoints(flat, NUM_POINTS);

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of resampled) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const scale = Math.max(maxX - minX, maxY - minY, 1e-4);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return resampled.map((p) => ({
    x: (p.x - cx) / scale,
    y: (p.y - cy) / scale,
  }));
}

function cloudDistance(a: Point2D[], b: Point2D[]): number {
  // Ordered + greedy nearest-neighbor blend so stroke direction variations still match cleanly
  let orderedDist = 0;
  let reverseDist = 0;
  for (let i = 0; i < a.length; i++) {
    orderedDist += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y);
    reverseDist += Math.hypot(a[i].x - b[a.length - 1 - i].x, a[i].y - b[a.length - 1 - i].y);
  }
  const dirBest = Math.min(orderedDist, reverseDist) / a.length;

  let nnSum = 0;
  for (const pa of a) {
    let best = Infinity;
    for (const pb of b) {
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      if (d < best) best = d;
    }
    nnSum += best;
  }
  for (const pb of b) {
    let best = Infinity;
    for (const pa of a) {
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      if (d < best) best = d;
    }
    nnSum += best;
  }
  const chamfer = nnSum / (2 * a.length);

  return dirBest * 0.45 + chamfer * 0.55;
}

interface GlyphTemplate {
  symbol: string;
  strokeCount?: number;
  cloud: Point2D[];
}

function buildTemplates(): GlyphTemplate[] {
  const raw: Array<{ symbol: string; strokes: Array<Array<[number, number]>> }> = [
    // 0
    {
      symbol: '0',
      strokes: [
        [
          [50, 5],
          [20, 20],
          [12, 50],
          [20, 82],
          [50, 95],
          [80, 82],
          [88, 50],
          [80, 20],
          [50, 5],
        ],
      ],
    },
    // 1 (vertical & hooked)
    {
      symbol: '1',
      strokes: [
        [
          [50, 8],
          [50, 92],
        ],
      ],
    },
    {
      symbol: '1',
      strokes: [
        [
          [32, 24],
          [52, 8],
          [52, 92],
        ],
      ],
    },
    // 2
    {
      symbol: '2',
      strokes: [
        [
          [22, 26],
          [45, 10],
          [75, 18],
          [78, 40],
          [20, 90],
          [84, 90],
        ],
      ],
    },
    // 3
    {
      symbol: '3',
      strokes: [
        [
          [22, 18],
          [58, 10],
          [78, 28],
          [46, 48],
          [80, 68],
          [58, 90],
          [20, 84],
        ],
      ],
    },
    // 4 (single-stroke & two-stroke)
    {
      symbol: '4',
      strokes: [
        [
          [65, 12],
          [18, 65],
          [85, 65],
        ],
        [
          [65, 12],
          [65, 92],
        ],
      ],
    },
    {
      symbol: '4',
      strokes: [
        [
          [24, 12],
          [20, 56],
          [82, 56],
        ],
        [
          [68, 12],
          [68, 92],
        ],
      ],
    },
    {
      symbol: '4',
      strokes: [
        [
          [68, 92],
          [68, 12],
          [18, 64],
          [86, 64],
        ],
      ],
    },
    // 5
    {
      symbol: '5',
      strokes: [
        [
          [78, 12],
          [26, 12],
          [22, 46],
          [68, 48],
          [80, 72],
          [52, 92],
          [20, 84],
        ],
      ],
    },
    {
      symbol: '5',
      strokes: [
        [
          [26, 12],
          [22, 46],
          [68, 48],
          [80, 72],
          [52, 92],
          [20, 84],
        ],
        [
          [26, 12],
          [78, 12],
        ],
      ],
    },
    // 6
    {
      symbol: '6',
      strokes: [
        [
          [72, 12],
          [34, 34],
          [20, 68],
          [44, 92],
          [76, 78],
          [70, 52],
          [36, 52],
          [22, 68],
        ],
      ],
    },
    // 7
    {
      symbol: '7',
      strokes: [
        [
          [18, 14],
          [84, 14],
          [40, 92],
        ],
      ],
    },
    // 8
    {
      symbol: '8',
      strokes: [
        [
          [50, 10],
          [24, 24],
          [50, 48],
          [78, 72],
          [50, 92],
          [22, 72],
          [50, 48],
          [76, 24],
          [50, 10],
        ],
      ],
    },
    // 9
    {
      symbol: '9',
      strokes: [
        [
          [76, 34],
          [50, 12],
          [24, 28],
          [34, 50],
          [76, 38],
          [72, 92],
        ],
      ],
    },
    {
      symbol: '9',
      strokes: [
        [
          [76, 34],
          [50, 12],
          [24, 28],
          [34, 50],
          [76, 38],
          [44, 92],
        ],
      ],
    },
    // +
    {
      symbol: '+',
      strokes: [
        [
          [50, 15],
          [50, 85],
        ],
        [
          [15, 50],
          [85, 50],
        ],
      ],
    },
    // * / multiply x
    {
      symbol: '*',
      strokes: [
        [
          [20, 20],
          [80, 80],
        ],
        [
          [80, 20],
          [20, 80],
        ],
      ],
    },
    // / divide slash
    {
      symbol: '/',
      strokes: [
        [
          [78, 12],
          [22, 88],
        ],
      ],
    },
    // sqrt radical
    {
      symbol: 'sqrt(',
      strokes: [
        [
          [10, 58],
          [26, 88],
          [46, 14],
          [94, 14],
        ],
      ],
    },
    // ^ power caret
    {
      symbol: '^',
      strokes: [
        [
          [20, 72],
          [50, 18],
          [80, 72],
        ],
      ],
    },
  ];

  return raw.map((item) => ({
    symbol: item.symbol,
    strokeCount: item.strokes.length,
    cloud: normalizeGlyphCloud(
      item.strokes.map((s) => s.map(([x, y]) => ({ x, y })))
    ),
  }));
}

const TEMPLATES = buildTemplates();

export interface StrokeCluster {
  strokes: StrokePoint[][];
  box: BoundingBox;
}

/**
 * Groups nearby ink strokes horizontally into character clusters (handling multi-stroke '+', '=', '4', '5', 'x', '÷').
 */
export function segmentStrokesIntoSymbols(strokes: StrokePoint[][]): StrokeCluster[] {
  if (strokes.length === 0) return [];

  const items = strokes.map((s) => ({
    strokes: [s],
    box: getStrokeBounds(s),
  }));

  // Sort primarily left-to-right by minX
  items.sort((a, b) => a.box.minX - b.box.minX);

  // Average character height reference
  const heights = items.map((it) => it.box.height).filter((h) => h > 8);
  const refHeight =
    heights.length > 0
      ? heights.reduce((acc, v) => acc + v, 0) / heights.length
      : 48;

  const merged: StrokeCluster[] = [];

  for (const current of items) {
    if (merged.length === 0) {
      merged.push(current);
      continue;
    }

    const prev = merged[merged.length - 1];
    const overlapX =
      Math.min(prev.box.maxX, current.box.maxX) -
      Math.max(prev.box.minX, current.box.minX);
    const minWidth = Math.max(12, Math.min(prev.box.width, current.box.width));
    const centerDx = Math.abs(current.box.centerX - prev.box.centerX);

    // Check if strokes overlap horizontally (like '=' two bars, '+' cross, '÷' bar+dots, 'x', '4', '5')
    // Special care for √ radical: only merge if current is a small dot/bar, NOT digits inside the radical roof!
    const prevLooksLikeRadical =
      prev.strokes.length === 1 &&
      prev.box.width > refHeight * 0.9 &&
      prev.strokes[0][prev.strokes[0].length - 1].x > prev.box.centerX &&
      prev.strokes[0][prev.strokes[0].length - 1].y < prev.box.minY + prev.box.height * 0.35;

    const shouldMerge =
      !prevLooksLikeRadical &&
      (overlapX > minWidth * 0.38 || centerDx < refHeight * 0.28);

    if (shouldMerge) {
      const combinedStrokes = [...prev.strokes, ...current.strokes];
      const allPts = combinedStrokes.flat();
      prev.strokes = combinedStrokes;
      prev.box = getStrokeBounds(allPts);
    } else {
      merged.push(current);
    }
  }

  return merged;
}

export function classifySymbolCluster(
  cluster: StrokeCluster,
  refHeight: number
): string {
  const { strokes, box } = cluster;
  const aspect = box.width / Math.max(1, box.height);

  // 1. Small dot -> decimal point
  if (
    strokes.length === 1 &&
    box.width < refHeight * 0.3 &&
    box.height < refHeight * 0.3
  ) {
    return '.';
  }

  // 2. Two horizontal parallel bars -> '='
  if (strokes.length === 2) {
    const b0 = getStrokeBounds(strokes[0]);
    const b1 = getStrokeBounds(strokes[1]);
    const bothHoriz =
      b0.width > b0.height * 2.0 && b1.width > b1.height * 2.0;
    if (bothHoriz) {
      return '=';
    }

    // Two crossing strokes -> '+' vs '*'
    const s0 = strokes[0];
    const s1 = strokes[1];
    const ang0 = Math.abs(
      (Math.atan2(s0[s0.length - 1].y - s0[0].y, s0[s0.length - 1].x - s0[0].x) *
        180) /
        Math.PI
    );
    const ang1 = Math.abs(
      (Math.atan2(s1[s1.length - 1].y - s1[0].y, s1[s1.length - 1].x - s1[0].x) *
        180) /
        Math.PI
    );

    const isAxisAligned = (a: number) =>
      a < 25 || a > 155 || (a > 65 && a < 115);
    const isDiagonal = (a: number) =>
      (a >= 25 && a <= 65) || (a >= 115 && a <= 155);

    if (isAxisAligned(ang0) && isAxisAligned(ang1) && b0.width + b1.width > refHeight * 0.5) {
      // Distinguish '+' from 2-stroke '4' or '5'
      const c0x = (b0.minX + b0.maxX) / 2;
      const c1x = (b1.minX + b1.maxX) / 2;
      const c0y = (b0.minY + b0.maxY) / 2;
      const c1y = (b1.minY + b1.maxY) / 2;
      if (
        Math.abs(c0x - c1x) < box.width * 0.32 &&
        Math.abs(c0y - c1y) < box.height * 0.32
      ) {
        return '+';
      }
    }

    if (isDiagonal(ang0) && isDiagonal(ang1)) {
      return '*';
    }
  }

  // 3. Three strokes: horizontal bar + two dots -> division '÷' -> '/'
  if (strokes.length === 3) {
    const boxes = strokes.map(getStrokeBounds);
    const horizBars = boxes.filter((b) => b.width > b.height * 2.2);
    const dots = boxes.filter(
      (b) => b.width < refHeight * 0.35 && b.height < refHeight * 0.35
    );
    if (horizBars.length === 1 && dots.length === 2) {
      return '/';
    }
  }

  // 4. Single-stroke geometric primitives
  if (strokes.length === 1) {
    const pts = strokes[0];
    const first = pts[0];
    const last = pts[pts.length - 1];
    const pathLen = getPathLength(pts);
    const directDist = Math.hypot(last.x - first.x, last.y - first.y);
    const straightness = directDist / Math.max(1, pathLen);

    // Horizontal single line -> '-'
    if (aspect > 2.4 && straightness > 0.82) {
      return '-';
    }

    // Tall narrow vertical stroke -> '1'
    if (aspect < 0.36 && straightness > 0.78) {
      return '1';
    }

    // Diagonal single straight slash -> '/' vs '1'
    if (straightness > 0.88 && aspect >= 0.36 && aspect <= 1.15) {
      const dx = last.x - first.x;
      const dy = last.y - first.y;
      // Top-right to bottom-left or bottom-left to top-right
      if ((dx < -box.width * 0.35 && dy > 0) || (dx > box.width * 0.35 && dy < 0)) {
        return '/';
      }
      if (Math.abs(dx) < box.height * 0.32) {
        return '1';
      }
    }

    // Radical √ check: starts mid-left, dips down, shoots up, extends right along top
    if (
      pts.length >= 6 &&
      last.x > box.minX + box.width * 0.75 &&
      last.y < box.minY + box.height * 0.32 &&
      first.x < box.minX + box.width * 0.35 &&
      first.y > box.minY + box.height * 0.3
    ) {
      // Confirm there was a valley near bottom-left
      const hasBottomDip = pts.some(
        (p) =>
          p.x < box.minX + box.width * 0.55 && p.y > box.minY + box.height * 0.72
      );
      if (hasBottomDip) {
        return 'sqrt(';
      }
    }

    // Closed single loop -> '0'
    const closeDist = Math.hypot(last.x - first.x, last.y - first.y);
    const diag = Math.hypot(box.width, box.height);
    if (closeDist < diag * 0.24 && aspect > 0.45 && aspect < 1.25) {
      // Check if center is empty (distinguish '0' from '8')
      const midHits = pts.filter(
        (p) =>
          Math.abs(p.x - box.centerX) < box.width * 0.2 &&
          Math.abs(p.y - box.centerY) < box.height * 0.18
      );
      if (midHits.length === 0) {
        return '0';
      }
    }
  }

  // 5. Point-Cloud Template Match for Digits & Operators
  const cloud = normalizeGlyphCloud(strokes);
  let bestSymbol = '1';
  let bestScore = Infinity;

  for (const tpl of TEMPLATES) {
    let score = cloudDistance(cloud, tpl.cloud);
    // Slight bonus if stroke count matches exactly
    if (tpl.strokeCount && tpl.strokeCount !== strokes.length) {
      score += 0.06;
    }
    if (score < bestScore) {
      bestScore = score;
      bestSymbol = tpl.symbol;
    }
  }

  return bestSymbol;
}

/**
 * Safe recursive-descent arithmetic & scientific math evaluator (zero eval/Function).
 * Supports +, -, *, ×, /, ÷, ^, sqrt(), √, sin(), cos(), tan(), log(), ln(), pi, parentheses.
 */
export function evaluateMathExpression(rawExpr: string): string | null {
  let expr = rawExpr
    .trim()
    .replace(/=+$/, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*([0-9.]+)/g, 'sqrt($1)')
    .replace(/\bpi\b|π/gi, String(Math.PI))
    .trim();

  if (!expr) return null;

  // Auto-close unclosed parentheses (e.g. from handwritten 'sqrt(144')
  const openParens = (expr.match(/\(/g) || []).length;
  const closeParens = (expr.match(/\)/g) || []).length;
  if (openParens > closeParens) {
    expr += ')'.repeat(openParens - closeParens);
  }

  // Tokenize
  type Token =
    | { type: 'num'; value: number }
    | { type: 'op'; value: string }
    | { type: 'fn'; value: string }
    | { type: 'lparen' }
    | { type: 'rparen' };

  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i++];
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) return null;
      tokens.push({ type: 'num', value: parsed });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z]/.test(expr[i])) {
        ident += expr[i++];
      }
      tokens.push({ type: 'fn', value: ident.toLowerCase() });
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    return null;
  }

  if (tokens.length === 0) return null;

  let pos = 0;

  function parseExpr(): number {
    let val = parseTerm();
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        pos++;
        const rhs = parseTerm();
        val = tok.value === '+' ? val + rhs : val - rhs;
      } else {
        break;
      }
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        pos++;
        const rhs = parsePower();
        val = tok.value === '*' ? val * rhs : val / rhs;
      } else {
        break;
      }
    }
    return val;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'op' && tok.value === '^') {
        pos++;
        const exp = parsePower();
        return Math.pow(base, exp);
      }
    }
    return base;
  }

  function parseUnary(): number {
    if (pos >= tokens.length) return NaN;
    const tok = tokens[pos];
    if (tok.type === 'op' && tok.value === '-') {
      pos++;
      return -parseUnary();
    }
    if (tok.type === 'op' && tok.value === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (pos >= tokens.length) return NaN;
    const tok = tokens[pos];

    if (tok.type === 'num') {
      pos++;
      return tok.value;
    }

    if (tok.type === 'fn') {
      pos++;
      const arg = parsePrimary();
      switch (tok.value) {
        case 'sqrt':
        case 'root':
          return Math.sqrt(arg);
        case 'sin':
          return Math.sin((arg * Math.PI) / 180);
        case 'cos':
          return Math.cos((arg * Math.PI) / 180);
        case 'tan':
          return Math.tan((arg * Math.PI) / 180);
        case 'log':
          return Math.log10(arg);
        case 'ln':
          return Math.log(arg);
        case 'abs':
          return Math.abs(arg);
        default:
          return NaN;
      }
    }

    if (tok.type === 'lparen') {
      pos++;
      const inner = parseExpr();
      if (pos < tokens.length && tokens[pos].type === 'rparen') {
        pos++;
      }
      return inner;
    }

    return NaN;
  }

  try {
    const res = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(res)) {
      return null;
    }
    // Clean floating point rounding (e.g. 0.1 + 0.2 -> 0.3)
    const rounded = Math.round(res * 1e8) / 1e8;
    return String(rounded);
  } catch {
    return null;
  }
}

export interface HandwrittenMathResult {
  expressionText: string;
  solvedAnswer: string | null;
  fullText: string;
  box: BoundingBox;
}

export function recognizeHandwrittenMathOrDigits(
  strokes: StrokePoint[][]
): HandwrittenMathResult | null {
  if (strokes.length === 0) return null;

  const clusters = segmentStrokesIntoSymbols(strokes);
  if (clusters.length === 0) return null;

  const allPts = strokes.flat();
  const totalBox = getStrokeBounds(allPts);

  const heights = clusters.map((c) => c.box.height).filter((h) => h > 8);
  const refHeight =
    heights.length > 0
      ? heights.reduce((a, b) => a + b, 0) / heights.length
      : totalBox.height;

  const symbols = clusters.map((c) => classifySymbolCluster(c, refHeight));
  let rawString = symbols.join('');

  // Pretty-format sqrt( -> √
  const endsWithEquals = rawString.endsWith('=');
  const solved = endsWithEquals ? evaluateMathExpression(rawString) : null;

  const prettyExpr = rawString
    .replace(/sqrt\(/g, '√(')
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/\+/g, ' + ')
    .replace(/(?<!^)-/g, ' - ')
    .replace(/=/g, ' =')
    .replace(/\s+/g, ' ')
    .trim();

  const fullText =
    solved !== null ? `${prettyExpr} ${solved}` : prettyExpr;

  return {
    expressionText: prettyExpr,
    solvedAnswer: solved,
    fullText,
    box: totalBox,
  };
}
