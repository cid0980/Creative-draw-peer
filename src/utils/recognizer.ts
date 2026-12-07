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
      const t = Math.max(
        0,
        Math.min(1, ((p.x - start.x) * dx + (p.y - start.y) * dy) / lenSq)
      );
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

  if (heldAtEnd && endDist / Math.max(1, pathLen) > 0.92 && diag > 45) {
    return {
      kind: 'line',
      x1: first.x,
      y1: first.y,
      x2: last.x,
      y2: last.y,
    };
  }

  const closureRatio = endDist / diag;
  const maxClosure = heldAtEnd ? 0.36 : 0.24;
  if (closureRatio > maxClosure || box.width < 26 || box.height < 26) {
    return null;
  }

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

  const simplified = rdpSimplify(points, diag * 0.075);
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
// $P Multi-Stroke Point-Cloud + Tangent Vector Recognizer (Digits, Math & A-Z / a-z)
// ============================================================================

const NUM_POINTS = 36;

interface CloudPoint {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

interface Point2D {
  x: number;
  y: number;
}

function resampleSingleStroke(pts: Point2D[], n: number): CloudPoint[] {
  if (pts.length === 0) return [];
  if (pts.length === 1 || n <= 1) {
    return Array.from({ length: Math.max(1, n) }, () => ({
      x: pts[0].x,
      y: pts[0].y,
      dx: 0,
      dy: 0,
    }));
  }

  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (totalLen < 1e-5) {
    return Array.from({ length: n }, () => ({
      x: pts[0].x,
      y: pts[0].y,
      dx: 0,
      dy: 0,
    }));
  }

  const interval = totalLen / (n - 1);
  let D = 0;
  const working = pts.map((p) => ({ ...p }));
  const sampled: Point2D[] = [{ ...working[0] }];

  for (let i = 1; i < working.length; i++) {
    const d = Math.hypot(
      working[i].x - working[i - 1].x,
      working[i].y - working[i - 1].y
    );
    if (D + d >= interval) {
      const qx =
        working[i - 1].x + ((interval - D) / d) * (working[i].x - working[i - 1].x);
      const qy =
        working[i - 1].y + ((interval - D) / d) * (working[i].y - working[i - 1].y);
      const q = { x: qx, y: qy };
      sampled.push(q);
      working.splice(i, 0, q);
      D = 0;
    } else {
      D += d;
    }
  }

  while (sampled.length < n) {
    sampled.push({ ...working[working.length - 1] });
  }
  const trimmed = sampled.slice(0, n);

  return trimmed.map((pt, idx) => {
    const prev = trimmed[Math.max(0, idx - 1)];
    const next = trimmed[Math.min(trimmed.length - 1, idx + 1)];
    const vx = next.x - prev.x;
    const vy = next.y - prev.y;
    const vlen = Math.hypot(vx, vy) || 1;
    // Undirected axis orientation via double-angle representation (stroke-direction invariant!)
    const ang = Math.atan2(vy / vlen, vx / vlen);
    return {
      x: pt.x,
      y: pt.y,
      dx: Math.cos(2 * ang),
      dy: Math.sin(2 * ang),
    };
  });
}

/**
 * Normalizes a multi-stroke glyph WITHOUT connecting separate strokes with false jump lines!
 * Allocates NUM_POINTS proportionally across strokes by arc length, then scales preserving aspect ratio.
 */
function normalizeGlyphCloud(strokes: Point2D[][]): {
  cloud: CloudPoint[];
  aspect: number;
} {
  const lengths = strokes.map((s) => {
    let l = 0;
    for (let i = 1; i < s.length; i++) {
      l += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
    }
    return Math.max(4, l);
  });
  const totalLen = lengths.reduce((a, b) => a + b, 0) || 1;

  const cloud: CloudPoint[] = [];
  let remaining = NUM_POINTS;
  for (let i = 0; i < strokes.length; i++) {
    const count =
      i === strokes.length - 1
        ? Math.max(1, remaining)
        : Math.max(2, Math.round((lengths[i] / totalLen) * NUM_POINTS));
    remaining = Math.max(1, remaining - count);
    cloud.push(...resampleSingleStroke(strokes[i], count));
  }

  // Trim or pad to exact NUM_POINTS
  while (cloud.length < NUM_POINTS && cloud.length > 0) {
    cloud.push({ ...cloud[cloud.length - 1] });
  }
  const fixed = cloud.slice(0, NUM_POINTS);

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of fixed) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const w = Math.max(1e-3, maxX - minX);
  const h = Math.max(1e-3, maxY - minY);
  const scale = Math.max(w, h);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return {
    aspect: w / h,
    cloud: fixed.map((p) => ({
      x: (p.x - cx) / scale,
      y: (p.y - cy) / scale,
      dx: p.dx,
      dy: p.dy,
    })),
  };
}

function cloudDistance(
  a: { cloud: CloudPoint[]; aspect: number },
  b: { cloud: CloudPoint[]; aspect: number }
): number {
  const ca = a.cloud;
  const cb = b.cloud;

  // Symmetric Chamfer distance including tangent orientation similarity
  let sumAB = 0;
  for (const pa of ca) {
    let best = Infinity;
    for (const pb of cb) {
      const spatial = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      const orient = Math.hypot(pa.dx - pb.dx, pa.dy - pb.dy) * 0.14;
      const d = spatial + orient;
      if (d < best) best = d;
    }
    sumAB += best;
  }

  let sumBA = 0;
  for (const pb of cb) {
    let best = Infinity;
    for (const pa of ca) {
      const spatial = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      const orient = Math.hypot(pa.dx - pb.dx, pa.dy - pb.dy) * 0.14;
      const d = spatial + orient;
      if (d < best) best = d;
    }
    sumBA += best;
  }

  const chamfer = (sumAB + sumBA) / (2 * ca.length);

  // Ordered start/end bonus (helps distinguish e.g. '2' vs 'Z', 'S' vs '5', '6' vs '9', 'b' vs 'd')
  const startEndDist =
    (Math.hypot(ca[0].x - cb[0].x, ca[0].y - cb[0].y) +
      Math.hypot(
        ca[ca.length - 1].x - cb[cb.length - 1].x,
        ca[ca.length - 1].y - cb[cb.length - 1].y
      )) *
    0.09;

  // Aspect ratio penalty so tall thin glyphs don't match wide flat glyphs
  const aspectPenalty =
    Math.abs(Math.log(Math.max(0.15, Math.min(6, a.aspect / b.aspect)))) * 0.08;

  return chamfer + startEndDist + aspectPenalty;
}

interface GlyphTemplate {
  symbol: string;
  strokeCount: number;
  norm: { cloud: CloudPoint[]; aspect: number };
}

type RawTemplateDef = {
  symbol: string;
  strokes: Array<Array<[number, number]>>;
};

function compileTemplates(defs: RawTemplateDef[]): GlyphTemplate[] {
  return defs.map((d) => ({
    symbol: d.symbol,
    strokeCount: d.strokes.length,
    norm: normalizeGlyphCloud(
      d.strokes.map((s) => s.map(([x, y]) => ({ x, y })))
    ),
  }));
}

const MATH_RAW_TEMPLATES: RawTemplateDef[] = [
  {
    symbol: '0',
    strokes: [
      [
        [50, 6],
        [20, 20],
        [12, 50],
        [20, 82],
        [50, 94],
        [80, 82],
        [88, 50],
        [80, 20],
        [50, 6],
      ],
    ],
  },
  { symbol: '1', strokes: [[[50, 8], [50, 92]]] },
  { symbol: '1', strokes: [[[32, 24], [52, 8], [52, 92]]] },
  {
    symbol: '2',
    strokes: [[[22, 26], [45, 10], [75, 18], [78, 40], [20, 90], [84, 90]]],
  },
  {
    symbol: '3',
    strokes: [
      [[22, 18], [58, 10], [78, 28], [46, 48], [80, 68], [58, 90], [20, 84]],
    ],
  },
  {
    symbol: '4',
    strokes: [
      [[65, 12], [18, 65], [85, 65]],
      [[65, 12], [65, 92]],
    ],
  },
  {
    symbol: '4',
    strokes: [
      [[24, 12], [20, 56], [82, 56]],
      [[68, 12], [68, 92]],
    ],
  },
  { symbol: '4', strokes: [[[68, 92], [68, 12], [18, 64], [86, 64]]] },
  {
    symbol: '5',
    strokes: [
      [[78, 12], [26, 12], [22, 46], [68, 48], [80, 72], [52, 92], [20, 84]],
    ],
  },
  {
    symbol: '5',
    strokes: [
      [[26, 12], [22, 46], [68, 48], [80, 72], [52, 92], [20, 84]],
      [[26, 12], [78, 12]],
    ],
  },
  {
    symbol: '6',
    strokes: [
      [[72, 12], [34, 34], [20, 68], [44, 92], [76, 78], [70, 52], [36, 52], [22, 68]],
    ],
  },
  { symbol: '7', strokes: [[[18, 14], [84, 14], [40, 92]]] },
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
  {
    symbol: '9',
    strokes: [[[76, 34], [50, 12], [24, 28], [34, 50], [76, 38], [72, 92]]],
  },
  {
    symbol: '9',
    strokes: [[[76, 34], [50, 12], [24, 28], [34, 50], [76, 38], [44, 92]]],
  },
  {
    symbol: '+',
    strokes: [
      [[50, 15], [50, 85]],
      [[15, 50], [85, 50]],
    ],
  },
  {
    symbol: '*',
    strokes: [
      [[20, 20], [80, 80]],
      [[80, 20], [20, 80]],
    ],
  },
  { symbol: '/', strokes: [[[78, 12], [22, 88]]] },
  { symbol: 'sqrt(', strokes: [[[10, 58], [26, 88], [46, 14], [94, 14]]] },
  { symbol: '^', strokes: [[[20, 72], [50, 18], [80, 72]]] },
  { symbol: '(', strokes: [[[65, 10], [35, 50], [65, 90]]] },
  { symbol: ')', strokes: [[[35, 10], [65, 50], [35, 90]]] },
];

// Comprehensive Uppercase & Lowercase Handwriting Templates (A-Z, a-z, digits)
const LETTER_RAW_TEMPLATES: RawTemplateDef[] = [
  // A
  {
    symbol: 'A',
    strokes: [
      [[18, 92], [50, 10], [82, 92]],
      [[30, 62], [70, 62]],
    ],
  },
  {
    symbol: 'A',
    strokes: [
      [[50, 10], [18, 92]],
      [[50, 10], [82, 92]],
      [[30, 62], [70, 62]],
    ],
  },
  // a
  {
    symbol: 'a',
    strokes: [
      [[72, 36], [44, 28], [22, 48], [26, 78], [52, 86], [72, 66], [72, 32], [76, 88]],
    ],
  },
  // B
  {
    symbol: 'B',
    strokes: [
      [[24, 10], [24, 90]],
      [[24, 10], [66, 14], [74, 32], [58, 48], [24, 48], [68, 52], [78, 72], [62, 90], [24, 90]],
    ],
  },
  {
    symbol: 'B',
    strokes: [
      [[24, 90], [24, 10], [66, 14], [74, 32], [24, 48], [76, 68], [62, 90], [24, 90]],
    ],
  },
  // b
  {
    symbol: 'b',
    strokes: [[[24, 8], [24, 90], [28, 56], [56, 48], [76, 66], [58, 90], [24, 88]]],
  },
  {
    symbol: 'b',
    strokes: [
      [[24, 8], [24, 90]],
      [[24, 56], [56, 48], [76, 66], [58, 90], [24, 88]],
    ],
  },
  // C
  {
    symbol: 'C',
    strokes: [[[78, 22], [52, 10], [22, 26], [16, 54], [24, 82], [54, 92], [80, 80]]],
  },
  // D
  {
    symbol: 'D',
    strokes: [
      [[24, 10], [24, 90]],
      [[24, 10], [64, 16], [82, 50], [64, 84], [24, 90]],
    ],
  },
  {
    symbol: 'D',
    strokes: [[[24, 90], [24, 10], [64, 16], [82, 50], [64, 84], [24, 90]]],
  },
  // d
  {
    symbol: 'd',
    strokes: [[[74, 56], [44, 48], [22, 66], [42, 90], [74, 82], [74, 8], [74, 90]]],
  },
  {
    symbol: 'd',
    strokes: [
      [[74, 56], [42, 48], [22, 68], [44, 90], [74, 82]],
      [[74, 8], [74, 90]],
    ],
  },
  // E
  {
    symbol: 'E',
    strokes: [
      [[76, 12], [24, 12], [24, 90], [78, 90]],
      [[24, 50], [66, 50]],
    ],
  },
  {
    symbol: 'E',
    strokes: [
      [[24, 12], [24, 90]],
      [[24, 12], [76, 12]],
      [[24, 50], [66, 50]],
      [[24, 90], [78, 90]],
    ],
  },
  // e
  {
    symbol: 'e',
    strokes: [
      [[20, 54], [78, 54], [74, 32], [48, 24], [22, 40], [20, 68], [48, 88], [76, 80]],
    ],
  },
  // F
  {
    symbol: 'F',
    strokes: [
      [[76, 12], [24, 12], [24, 90]],
      [[24, 50], [66, 50]],
    ],
  },
  {
    symbol: 'F',
    strokes: [
      [[24, 12], [24, 90]],
      [[24, 12], [76, 12]],
      [[24, 50], [66, 50]],
    ],
  },
  // f
  {
    symbol: 'f',
    strokes: [
      [[72, 16], [48, 10], [42, 34], [42, 92]],
      [[22, 46], [64, 46]],
    ],
  },
  // G
  {
    symbol: 'G',
    strokes: [
      [
        [78, 22],
        [50, 10],
        [20, 28],
        [16, 56],
        [28, 86],
        [62, 90],
        [80, 72],
        [80, 54],
        [52, 54],
      ],
    ],
  },
  // g
  {
    symbol: 'g',
    strokes: [
      [[74, 28], [42, 22], [22, 40], [42, 56], [74, 44], [74, 82], [50, 96], [24, 88]],
    ],
  },
  // H
  {
    symbol: 'H',
    strokes: [
      [[22, 10], [22, 90]],
      [[78, 10], [78, 90]],
      [[22, 50], [78, 50]],
    ],
  },
  // h
  {
    symbol: 'h',
    strokes: [[[24, 8], [24, 90], [26, 56], [54, 46], [74, 58], [74, 90]]],
  },
  // I
  {
    symbol: 'I',
    strokes: [
      [[26, 12], [74, 12]],
      [[50, 12], [50, 88]],
      [[26, 88], [74, 88]],
    ],
  },
  // i
  {
    symbol: 'i',
    strokes: [
      [[50, 36], [50, 90]],
      [[50, 14], [51, 16]],
    ],
  },
  // J
  {
    symbol: 'J',
    strokes: [[[68, 12], [68, 72], [52, 90], [28, 84], [22, 68]]],
  },
  {
    symbol: 'J',
    strokes: [
      [[34, 12], [82, 12]],
      [[60, 12], [60, 74], [44, 90], [24, 80]],
    ],
  },
  // K
  {
    symbol: 'K',
    strokes: [
      [[24, 10], [24, 90]],
      [[76, 14], [26, 52], [78, 90]],
    ],
  },
  {
    symbol: 'K',
    strokes: [
      [[24, 10], [24, 90]],
      [[76, 14], [26, 52]],
      [[36, 46], [78, 90]],
    ],
  },
  // L
  {
    symbol: 'L',
    strokes: [[[24, 10], [24, 90], [78, 90]]],
  },
  // M
  {
    symbol: 'M',
    strokes: [[[16, 90], [18, 12], [50, 58], [82, 12], [84, 90]]],
  },
  {
    symbol: 'M',
    strokes: [
      [[16, 12], [16, 90]],
      [[16, 12], [50, 58], [84, 12], [84, 90]],
    ],
  },
  // m
  {
    symbol: 'm',
    strokes: [
      [
        [14, 42],
        [14, 88],
        [16, 52],
        [34, 42],
        [50, 54],
        [50, 88],
        [52, 52],
        [70, 42],
        [86, 54],
        [86, 88],
      ],
    ],
  },
  // N
  {
    symbol: 'N',
    strokes: [[[20, 90], [20, 12], [80, 90], [80, 12]]],
  },
  {
    symbol: 'N',
    strokes: [
      [[20, 12], [20, 90]],
      [[20, 12], [80, 90], [80, 12]],
    ],
  },
  // n
  {
    symbol: 'n',
    strokes: [[[22, 40], [22, 88], [26, 52], [54, 40], [76, 54], [76, 88]]],
  },
  // O
  {
    symbol: 'O',
    strokes: [
      [
        [50, 8],
        [20, 22],
        [12, 50],
        [20, 80],
        [50, 92],
        [80, 80],
        [88, 50],
        [80, 22],
        [50, 8],
      ],
    ],
  },
  // P
  {
    symbol: 'P',
    strokes: [
      [[24, 10], [24, 90]],
      [[24, 10], [66, 14], [78, 32], [64, 52], [24, 52]],
    ],
  },
  {
    symbol: 'P',
    strokes: [[[24, 90], [24, 10], [66, 14], [78, 32], [64, 52], [24, 52]]],
  },
  // Q
  {
    symbol: 'Q',
    strokes: [
      [
        [50, 10],
        [20, 24],
        [14, 52],
        [24, 82],
        [52, 90],
        [80, 78],
        [86, 50],
        [78, 22],
        [50, 10],
      ],
      [[56, 66], [86, 94]],
    ],
  },
  // R
  {
    symbol: 'R',
    strokes: [
      [[24, 10], [24, 90]],
      [[24, 10], [66, 14], [78, 32], [62, 50], [24, 50], [78, 90]],
    ],
  },
  {
    symbol: 'R',
    strokes: [
      [[24, 90], [24, 10], [66, 14], [78, 32], [62, 50], [24, 50], [78, 90]],
    ],
  },
  // r
  {
    symbol: 'r',
    strokes: [[[26, 38], [26, 88], [28, 52], [50, 38], [74, 42]]],
  },
  // S
  {
    symbol: 'S',
    strokes: [
      [[76, 20], [50, 10], [24, 22], [28, 42], [72, 58], [76, 78], [48, 92], [20, 80]],
    ],
  },
  // T
  {
    symbol: 'T',
    strokes: [
      [[14, 12], [86, 12]],
      [[50, 12], [50, 90]],
    ],
  },
  // t
  {
    symbol: 't',
    strokes: [
      [[48, 10], [48, 82], [64, 90]],
      [[24, 40], [72, 40]],
    ],
  },
  {
    symbol: 't',
    strokes: [
      [[50, 10], [50, 90]],
      [[24, 42], [76, 42]],
    ],
  },
  // U
  {
    symbol: 'U',
    strokes: [[[20, 12], [20, 68], [36, 88], [64, 88], [80, 68], [80, 12]]],
  },
  // u
  {
    symbol: 'u',
    strokes: [[[20, 36], [20, 74], [42, 88], [72, 72], [72, 36], [74, 88]]],
  },
  // V
  {
    symbol: 'V',
    strokes: [[[18, 12], [50, 90], [82, 12]]],
  },
  // W
  {
    symbol: 'W',
    strokes: [[[12, 14], [30, 88], [50, 44], [70, 88], [88, 14]]],
  },
  // X
  {
    symbol: 'X',
    strokes: [
      [[18, 12], [82, 88]],
      [[82, 12], [18, 88]],
    ],
  },
  // Y
  {
    symbol: 'Y',
    strokes: [
      [[18, 12], [50, 50]],
      [[82, 12], [50, 50], [50, 90]],
    ],
  },
  {
    symbol: 'Y',
    strokes: [
      [[18, 12], [50, 50], [82, 12]],
      [[50, 50], [50, 90]],
    ],
  },
  // y
  {
    symbol: 'y',
    strokes: [
      [[22, 26], [48, 60]],
      [[78, 26], [30, 94]],
    ],
  },
  // Z
  {
    symbol: 'Z',
    strokes: [[[18, 14], [82, 14], [18, 88], [84, 88]]],
  },
  // Question & Exclamation marks
  {
    symbol: '?',
    strokes: [
      [[26, 24], [50, 10], [74, 24], [68, 44], [48, 58], [48, 68]],
      [[48, 86], [49, 88]],
    ],
  },
  {
    symbol: '!',
    strokes: [
      [[50, 10], [50, 66]],
      [[50, 84], [51, 88]],
    ],
  },
];

const MATH_TEMPLATES = compileTemplates(MATH_RAW_TEMPLATES);
const LETTER_TEMPLATES = compileTemplates(LETTER_RAW_TEMPLATES);

export interface StrokeCluster {
  strokes: StrokePoint[][];
  box: BoundingBox;
}

export function segmentStrokesIntoSymbols(
  strokes: StrokePoint[][],
  mode: 'math' | 'text' = 'math'
): StrokeCluster[] {
  if (strokes.length === 0) return [];

  const items = strokes.map((s) => ({
    strokes: [s],
    box: getStrokeBounds(s),
  }));

  items.sort((a, b) => a.box.minX - b.box.minX);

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
    const minWidth = Math.max(10, Math.min(prev.box.width, current.box.width));
    const centerDx = Math.abs(current.box.centerX - prev.box.centerX);

    const prevLooksLikeRadical =
      mode === 'math' &&
      prev.strokes.length === 1 &&
      prev.box.width > refHeight * 0.9 &&
      prev.strokes[0][prev.strokes[0].length - 1].x > prev.box.centerX &&
      prev.strokes[0][prev.strokes[0].length - 1].y <
        prev.box.minY + prev.box.height * 0.35;

    // Merge 'H' right vertical bar when crossbar is already attached to left bar,
    // OR when current is a horizontal crossbar bridging prev!
    const currentIsHorizontalBridge =
      mode === 'text' &&
      current.box.width > current.box.height * 2.2 &&
      overlapX >= -4;

    const prevHasHorizontalBridge =
      mode === 'text' &&
      prev.strokes.some((s) => {
        const b = getStrokeBounds(s);
        return b.width > b.height * 2.2;
      }) &&
      overlapX >= -6 &&
      current.box.width < refHeight * 0.38 &&
      current.box.height > refHeight * 0.65;

    const shouldMerge =
      !prevLooksLikeRadical &&
      (overlapX > minWidth * 0.34 ||
        centerDx < refHeight * 0.28 ||
        currentIsHorizontalBridge ||
        prevHasHorizontalBridge);

    if (shouldMerge) {
      const combinedStrokes = [...prev.strokes, ...current.strokes];
      const allPts = combinedStrokes.flat();
      prev.strokes = combinedStrokes;
      prev.box = getStrokeBounds(allPts);
    } else {
      merged.push(current);
    }
  }

  // Second pass: if a vertical bar is followed by a cluster whose crossbar touches it (e.g. H drawn L -> R -> mid), merge them!
  if (mode === 'text' && merged.length >= 2) {
    for (let i = merged.length - 1; i >= 1; i--) {
      const right = merged[i];
      const left = merged[i - 1];
      const gap = right.box.minX - left.box.maxX;
      const eitherHasHorizBridge = [...left.strokes, ...right.strokes].some((s) => {
        const b = getStrokeBounds(s);
        return (
          b.width > b.height * 2.2 &&
          b.minX <= left.box.maxX + 8 &&
          b.maxX >= right.box.minX - 8
        );
      });
      if (gap <= 8 && eitherHasHorizBridge) {
        const combined = [...left.strokes, ...right.strokes];
        left.strokes = combined;
        left.box = getStrokeBounds(combined.flat());
        merged.splice(i, 1);
      }
    }
  }

  return merged;
}

export function classifyMathSymbolCluster(
  cluster: StrokeCluster,
  refHeight: number
): string {
  const { strokes, box } = cluster;
  const aspect = box.width / Math.max(1, box.height);

  if (
    strokes.length === 1 &&
    box.width < refHeight * 0.3 &&
    box.height < refHeight * 0.3
  ) {
    return '.';
  }

  if (strokes.length === 2) {
    const b0 = getStrokeBounds(strokes[0]);
    const b1 = getStrokeBounds(strokes[1]);
    const bothHoriz =
      b0.width > b0.height * 2.0 && b1.width > b1.height * 2.0;
    if (bothHoriz) {
      return '=';
    }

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

    if (
      isAxisAligned(ang0) &&
      isAxisAligned(ang1) &&
      b0.width + b1.width > refHeight * 0.5
    ) {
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

  if (strokes.length === 1) {
    const pts = strokes[0];
    const first = pts[0];
    const last = pts[pts.length - 1];
    const pathLen = getPathLength(pts);
    const directDist = Math.hypot(last.x - first.x, last.y - first.y);
    const straightness = directDist / Math.max(1, pathLen);

    if (aspect > 2.4 && straightness > 0.82) {
      return '-';
    }

    if (aspect < 0.36 && straightness > 0.78) {
      return '1';
    }

    if (straightness > 0.88 && aspect >= 0.36 && aspect <= 1.15) {
      const dx = last.x - first.x;
      const dy = last.y - first.y;
      if ((dx < -box.width * 0.35 && dy > 0) || (dx > box.width * 0.35 && dy < 0)) {
        return '/';
      }
      if (Math.abs(dx) < box.height * 0.32) {
        return '1';
      }
    }

    if (
      pts.length >= 6 &&
      last.x > box.minX + box.width * 0.75 &&
      last.y < box.minY + box.height * 0.32 &&
      first.x < box.minX + box.width * 0.35 &&
      first.y > box.minY + box.height * 0.3
    ) {
      const hasBottomDip = pts.some(
        (p) =>
          p.x < box.minX + box.width * 0.55 && p.y > box.minY + box.height * 0.72
      );
      if (hasBottomDip) {
        return 'sqrt(';
      }
    }

    const closeDist = Math.hypot(last.x - first.x, last.y - first.y);
    const diag = Math.hypot(box.width, box.height);
    if (closeDist < diag * 0.24 && aspect > 0.45 && aspect < 1.25) {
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

  const norm = normalizeGlyphCloud(strokes);
  let bestSymbol = '1';
  let bestScore = Infinity;

  for (const tpl of MATH_TEMPLATES) {
    let score = cloudDistance(norm, tpl.norm);
    if (tpl.strokeCount !== strokes.length) {
      score += 0.045;
    }
    if (score < bestScore) {
      bestScore = score;
      bestSymbol = tpl.symbol;
    }
  }

  return bestSymbol;
}

export function classifyLetterSymbolCluster(
  cluster: StrokeCluster,
  refHeight: number,
  baselineY: number
): string {
  const { strokes, box } = cluster;
  const aspect = box.width / Math.max(1, box.height);

  // 1. Small punctuation dot -> '.'
  if (
    strokes.length === 1 &&
    box.width < refHeight * 0.28 &&
    box.height < refHeight * 0.28
  ) {
    return '.';
  }

  // 2. Dotted letters: 'i', 'j', '!', '?'
  if (strokes.length === 2) {
    const b0 = getStrokeBounds(strokes[0]);
    const b1 = getStrokeBounds(strokes[1]);
    const dotIdx =
      b0.width < refHeight * 0.32 && b0.height < refHeight * 0.32
        ? 0
        : b1.width < refHeight * 0.32 && b1.height < refHeight * 0.32
        ? 1
        : -1;

    if (dotIdx !== -1) {
      const dotBox = dotIdx === 0 ? b0 : b1;
      const bodyStroke = strokes[dotIdx === 0 ? 1 : 0];
      const bodyBox = dotIdx === 0 ? b1 : b0;

      // Dot ABOVE body -> 'i' or 'j'
      if (dotBox.centerY < bodyBox.minY + bodyBox.height * 0.25) {
        // Check if body curves left at bottom -> 'j'
        const lastPt = bodyStroke[bodyStroke.length - 1];
        if (
          bodyBox.width > bodyBox.height * 0.35 &&
          lastPt.x < bodyBox.centerX
        ) {
          return 'j';
        }
        return 'i';
      }

      // Dot BELOW body -> '!' or '?'
      if (dotBox.centerY > bodyBox.maxY - bodyBox.height * 0.15) {
        return bodyBox.width > bodyBox.height * 0.42 ? '?' : '!';
      }
    }

    // Two horizontal bars -> '='
    if (b0.width > b0.height * 2.2 && b1.width > b1.height * 2.2) {
      return '=';
    }

    // Check 'T' vs 't' vs '+' for 1 vertical + 1 horizontal stroke
    const isVert0 = b0.height > b0.width * 2.2;
    const isVert1 = b1.height > b1.width * 2.2;
    const isHoriz0 = b0.width > b0.height * 2.2;
    const isHoriz1 = b1.width > b1.height * 2.2;

    if ((isVert0 && isHoriz1) || (isVert1 && isHoriz0)) {
      const vertBox = isVert0 ? b0 : b1;
      const horizBox = isHoriz0 ? b0 : b1;
      const relY = (horizBox.centerY - vertBox.minY) / Math.max(1, vertBox.height);
      if (relY < 0.26) {
        return 'T';
      }
      return 't';
    }
  }

  // 3. Single-stroke vertical / horizontal primitives
  if (strokes.length === 1) {
    const pts = strokes[0];
    const first = pts[0];
    const last = pts[pts.length - 1];
    const pathLen = getPathLength(pts);
    const directDist = Math.hypot(last.x - first.x, last.y - first.y);
    const straightness = directDist / Math.max(1, pathLen);

    if (aspect > 2.5 && straightness > 0.84) {
      return '-';
    }

    if (aspect < 0.28 && straightness > 0.84) {
      return box.height > refHeight * 0.78 ? 'I' : 'l';
    }
  }

  // 4. Match against A-Z, a-z, and 0-9 templates
  const norm = normalizeGlyphCloud(strokes);
  let bestSymbol = 'a';
  let bestScore = Infinity;

  for (const tpl of LETTER_TEMPLATES) {
    let score = cloudDistance(norm, tpl.norm);
    if (tpl.strokeCount !== strokes.length) {
      score += 0.04;
    }
    if (score < bestScore) {
      bestScore = score;
      bestSymbol = tpl.symbol;
    }
  }

  // Case refinement for bicameral letters whose uppercase & lowercase share identical geometry (C/c, O/o, S/s, U/u, V/v, W/w, X/x, Z/z, P/p, K/k)
  const symmetricCaseLetters = new Set(['C', 'O', 'S', 'U', 'V', 'W', 'X', 'Z', 'P', 'K']);
  if (symmetricCaseLetters.has(bestSymbol.toUpperCase())) {
    const isTall = box.height >= refHeight * 0.82 && box.maxY <= baselineY + refHeight * 0.2;
    bestSymbol = isTall ? bestSymbol.toUpperCase() : bestSymbol.toLowerCase();
  }

  return bestSymbol;
}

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

  const openParens = (expr.match(/\(/g) || []).length;
  const closeParens = (expr.match(/\)/g) || []).length;
  if (openParens > closeParens) {
    expr += ')'.repeat(openParens - closeParens);
  }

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

  const clusters = segmentStrokesIntoSymbols(strokes, 'math');
  if (clusters.length === 0) return null;

  const allPts = strokes.flat();
  const totalBox = getStrokeBounds(allPts);

  const heights = clusters.map((c) => c.box.height).filter((h) => h > 8);
  const refHeight =
    heights.length > 0
      ? heights.reduce((a, b) => a + b, 0) / heights.length
      : totalBox.height;

  const symbols = clusters.map((c) => classifyMathSymbolCluster(c, refHeight));
  const rawString = symbols.join('');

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

  const fullText = solved !== null ? `${prettyExpr} ${solved}` : prettyExpr;

  return {
    expressionText: prettyExpr,
    solvedAnswer: solved,
    fullText,
    box: totalBox,
  };
}

export interface HandwrittenTextResult {
  text: string;
  box: BoundingBox;
}

/**
 * Recognizes handwritten letters (A-Z, a-z), words with automatic word-gap spacing,
 * and punctuation into clean editable text.
 */
export function recognizeHandwrittenLetters(
  strokes: StrokePoint[][]
): HandwrittenTextResult | null {
  if (strokes.length === 0) return null;

  const clusters = segmentStrokesIntoSymbols(strokes, 'text');
  if (clusters.length === 0) return null;

  const allPts = strokes.flat();
  const totalBox = getStrokeBounds(allPts);

  // Reference tall-character height (90th percentile of cluster heights)
  const sortedHeights = clusters
    .map((c) => c.box.height)
    .filter((h) => h > 8)
    .sort((a, b) => a - b);
  const refHeight =
    sortedHeights.length > 0
      ? sortedHeights[Math.min(sortedHeights.length - 1, Math.floor(sortedHeights.length * 0.8))]
      : totalBox.height;

  const baselineY =
    clusters.reduce((acc, c) => acc + c.box.maxY, 0) / clusters.length;

  let output = '';
  for (let i = 0; i < clusters.length; i++) {
    const ch = classifyLetterSymbolCluster(clusters[i], refHeight, baselineY);
    if (i > 0) {
      const gapX = clusters[i].box.minX - clusters[i - 1].box.maxX;
      const isPunct = ch === '.' || ch === '!' || ch === '?';
      // Insert space only when horizontal gap exceeds ~1.05x reference letter height (word boundary, not narrow 'i'/'l' kerning!)
      if (!isPunct && gapX > refHeight * 1.05) {
        output += ' ';
      }
    }
    output += ch;
  }

  // Normalize mid-word casing: if first char of a word is uppercase and third+ isn't all-caps, smooth interior false caps
  const words = output.split(' ').map((w) => {
    if (w.length <= 2) return w;
    const upperCount = (w.match(/[A-Z]/g) || []).length;
    if (upperCount === w.length) return w; // Intentional ALL CAPS acronym (e.g. DNA, ATP, CPU)
    return w[0] + w.slice(1).toLowerCase();
  });

  return {
    text: words.join(' '),
    box: totalBox,
  };
}
