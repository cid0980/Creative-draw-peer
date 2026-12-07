import { getStroke } from 'perfect-freehand';
import type {
  AnchorSide,
  CanvasElement,
  ConnectorAnchor,
  ConnectorElement,
  InkColorKey,
  ShapeElement,
  StrokePoint,
  StrokeWeight,
  TextElement,
} from '../types';

export const INK_SWATCHES: Array<{
  key: InkColorKey;
  label: string;
  light: string;
  dark: string;
}> = [
  { key: 'ink', label: 'Graphite Ink', light: '#18181B', dark: '#F4F4F5' },
  { key: 'cobalt', label: 'Cobalt Blue', light: '#2563EB', dark: '#3B82F6' },
  { key: 'terracotta', label: 'Terracotta', light: '#C2410C', dark: '#FB923C' },
  { key: 'forest', label: 'Forest Sage', light: '#15803D', dark: '#4ADE80' },
];

export function resolveInkColor(key: InkColorKey, isDark: boolean): string {
  const entry = INK_SWATCHES.find((s) => s.key === key) ?? INK_SWATCHES[0];
  return isDark ? entry.dark : entry.light;
}

export function resolveStrokeWidth(weight: StrokeWeight): number {
  return weight === 'bold' ? 4.25 : 2.25;
}

export function getSvgPathFromStroke(points: number[][]): string {
  if (!points.length) return '';

  const max = points.length - 1;
  const parts: string[] = [`M ${points[0][0].toFixed(2)},${points[0][1].toFixed(2)} Q`];

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[i === max ? 0 : i + 1];
    parts.push(
      `${a[0].toFixed(2)},${a[1].toFixed(2)} ${((a[0] + b[0]) / 2).toFixed(2)},${((a[1] + b[1]) / 2).toFixed(2)}`
    );
  }

  parts.push('Z');
  return parts.join(' ');
}

export function buildFreehandPath(points: StrokePoint[], weight: StrokeWeight): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const r = weight === 'bold' ? 3.5 : 1.8;
    const p = points[0];
    return `M ${(p.x - r).toFixed(2)},${p.y.toFixed(2)} a ${r},${r} 0 1,0 ${(r * 2).toFixed(2)},0 a ${r},${r} 0 1,0 ${(-r * 2).toFixed(2)},0`;
  }

  const outline = getStroke(
    points.map((pt) => [pt.x, pt.y, pt.pressure]),
    {
      size: weight === 'bold' ? 7.5 : 3.75,
      thinning: 0.52,
      smoothing: 0.58,
      streamline: 0.48,
      simulatePressure: true,
      start: { cap: true, taper: 0 },
      end: { cap: true, taper: 0 },
    }
  );

  return getSvgPathFromStroke(outline);
}

export function getElementBounds(
  el: ShapeElement | TextElement
): { x: number; y: number; width: number; height: number } {
  return {
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
  };
}

/**
 * Computes exact anchor coordinates on the edge of a Shape or Text container.
 */
export function resolveAnchorPoint(
  anchor: ConnectorAnchor,
  elementsMap: Record<string, CanvasElement>
): { x: number; y: number } | null {
  const target = elementsMap[anchor.elementId];
  if (!target || (target.type !== 'shape' && target.type !== 'text')) {
    return null;
  }

  const { x, y, width, height } = target;
  const r = Math.max(0, Math.min(1, anchor.ratio));

  if (target.type === 'shape' && target.variant === 'diamond') {
    const cx = x + width / 2;
    const cy = y + height / 2;
    const top = { x: cx, y };
    const right = { x: x + width, y: cy };
    const bottom = { x: cx, y: y + height };
    const left = { x, y: cy };

    switch (anchor.side) {
      case 'top':
        return { x: left.x + (top.x - left.x) * r, y: left.y + (top.y - left.y) * r };
      case 'right':
        return { x: top.x + (right.x - top.x) * r, y: top.y + (right.y - top.y) * r };
      case 'bottom':
        return { x: right.x + (bottom.x - right.x) * r, y: right.y + (bottom.y - right.y) * r };
      case 'left':
        return { x: bottom.x + (left.x - bottom.x) * r, y: bottom.y + (left.y - bottom.y) * r };
    }
  }

  switch (anchor.side) {
    case 'top':
      return { x: x + width * r, y };
    case 'right':
      return { x: x + width, y: y + height * r };
    case 'bottom':
      return { x: x + width * r, y: y + height };
    case 'left':
    default:
      return { x, y: y + height * r };
  }
}

function projectPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { x: number; y: number; t: number; dist: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const dist = Math.hypot(px - ax, py - ay);
    return { x: ax, y: ay, t: 0.5, dist };
  }
  const rawT = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  const t = Math.max(0.08, Math.min(0.92, rawT));
  const x = ax + t * dx;
  const y = ay + t * dy;
  const dist = Math.hypot(px - x, py - y);
  return { x, y, t, dist };
}

/**
 * Finds the nearest container edge within `snapRadiusWorld` (e.g. 16px in screen or world space).
 * Spec: "Starting or ending an ArrowUpRight within 16px of any Flowchart Shape or Text Container
 * anchors that endpoint to the container edge. Moving the container updates all attached arrows dynamically."
 */
export function findNearestEdgeAnchor(
  wx: number,
  wy: number,
  elements: CanvasElement[],
  snapThresholdWorld: number,
  excludeElementId?: string
): { anchor: ConnectorAnchor; x: number; y: number } | null {
  let bestDist = snapThresholdWorld;
  let bestResult: { anchor: ConnectorAnchor; x: number; y: number } | null = null;

  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.id === excludeElementId) continue;
    if (el.type !== 'shape' && el.type !== 'text') continue;

    const { x, y, width, height } = el;

    // Quick bounding box reject with margin
    if (
      wx < x - snapThresholdWorld ||
      wx > x + width + snapThresholdWorld ||
      wy < y - snapThresholdWorld ||
      wy > y + height + snapThresholdWorld
    ) {
      continue;
    }

    const segments: Array<{
      side: AnchorSide;
      ax: number;
      ay: number;
      bx: number;
      by: number;
    }> =
      el.type === 'shape' && el.variant === 'diamond'
        ? [
            { side: 'top', ax: x, ay: y + height / 2, bx: x + width / 2, by: y },
            { side: 'right', ax: x + width / 2, ay: y, bx: x + width, by: y + height / 2 },
            {
              side: 'bottom',
              ax: x + width,
              ay: y + height / 2,
              bx: x + width / 2,
              by: y + height,
            },
            { side: 'left', ax: x + width / 2, ay: y + height, bx: x, by: y + height / 2 },
          ]
        : [
            { side: 'top', ax: x, ay: y, bx: x + width, by: y },
            { side: 'right', ax: x + width, ay: y, bx: x + width, by: y + height },
            { side: 'bottom', ax: x, ay: y + height, bx: x + width, by: y + height },
            { side: 'left', ax: x, ay: y, bx: x, by: y + height },
          ];

    // Check if pointer is inside the box as well — snap to nearest edge!
    const isInside = wx >= x && wx <= x + width && wy >= y && wy <= y + height;

    for (const seg of segments) {
      const proj = projectPointToSegment(wx, wy, seg.ax, seg.ay, seg.bx, seg.by);
      if (proj.dist <= bestDist || (isInside && bestResult === null)) {
        if (proj.dist <= bestDist) {
          bestDist = proj.dist;
          bestResult = {
            anchor: {
              elementId: el.id,
              side: seg.side,
              ratio: proj.t,
            },
            x: proj.x,
            y: proj.y,
          };
        }
      }
    }

    // If pointer is inside the container and wasn't within 16px of border yet, snap to closest border edge
    if (!bestResult && isInside) {
      let minInsideDist = Infinity;
      for (const seg of segments) {
        const proj = projectPointToSegment(wx, wy, seg.ax, seg.ay, seg.bx, seg.by);
        if (proj.dist < minInsideDist) {
          minInsideDist = proj.dist;
          bestResult = {
            anchor: {
              elementId: el.id,
              side: seg.side,
              ratio: proj.t,
            },
            x: proj.x,
            y: proj.y,
          };
        }
      }
    }
  }

  return bestResult;
}

export function resolveConnectorEndpoints(
  conn: ConnectorElement,
  elementsMap: Record<string, CanvasElement>
): { x1: number; y1: number; x2: number; y2: number } {
  const startResolved = conn.startAnchor
    ? resolveAnchorPoint(conn.startAnchor, elementsMap)
    : null;
  const endResolved = conn.endAnchor
    ? resolveAnchorPoint(conn.endAnchor, elementsMap)
    : null;

  return {
    x1: startResolved ? startResolved.x : conn.startX,
    y1: startResolved ? startResolved.y : conn.startY,
    x2: endResolved ? endResolved.x : conn.endX,
    y2: endResolved ? endResolved.y : conn.endY,
  };
}

/**
 * Builds a clean curved or straight SVG path and arrowhead polygon for a connector.
 */
export function buildConnectorGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  startSide?: AnchorSide,
  endSide?: AnchorSide
): { path: string; arrowHead: string } {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 1) {
    return { path: `M ${x1} ${y1} L ${x2} ${y2}`, arrowHead: '' };
  }

  const offset = Math.min(90, Math.max(24, dist * 0.35));

  const dirVector = (side?: AnchorSide, fallbackDx = 0, fallbackDy = 0) => {
    switch (side) {
      case 'top':
        return { dx: 0, dy: -1 };
      case 'right':
        return { dx: 1, dy: 0 };
      case 'bottom':
        return { dx: 0, dy: 1 };
      case 'left':
        return { dx: -1, dy: 0 };
      default: {
        const len = Math.hypot(fallbackDx, fallbackDy) || 1;
        return { dx: fallbackDx / len, dy: fallbackDy / len };
      }
    }
  };

  let path: string;
  let tipAngle: number;

  if (startSide || endSide) {
    const sDir = dirVector(startSide, x2 - x1, y2 - y1);
    const eDir = dirVector(endSide, x1 - x2, y1 - y2);
    const c1x = x1 + sDir.dx * offset;
    const c1y = y1 + sDir.dy * offset;
    const c2x = x2 + eDir.dx * offset;
    const c2y = y2 + eDir.dy * offset;
    path = `M ${x1.toFixed(2)} ${y1.toFixed(2)} C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${x2.toFixed(2)} ${y2.toFixed(2)}`;
    // Tangent at t=1 is from c2 to (x2,y2)
    const tx = x2 - c2x;
    const ty = y2 - c2y;
    tipAngle = Math.hypot(tx, ty) > 0.5 ? Math.atan2(ty, tx) : Math.atan2(y2 - y1, x2 - x1);
  } else {
    path = `M ${x1.toFixed(2)} ${y1.toFixed(2)} L ${x2.toFixed(2)} ${y2.toFixed(2)}`;
    tipAngle = Math.atan2(y2 - y1, x2 - x1);
  }

  const headLen = 11;
  const headAngle = Math.PI / 6.2;
  const ax = x2 - headLen * Math.cos(tipAngle - headAngle);
  const ay = y2 - headLen * Math.sin(tipAngle - headAngle);
  const bx = x2 - headLen * Math.cos(tipAngle + headAngle);
  const by = y2 - headLen * Math.sin(tipAngle + headAngle);

  const arrowHead = `M ${ax.toFixed(2)} ${ay.toFixed(2)} L ${x2.toFixed(2)} ${y2.toFixed(2)} L ${bx.toFixed(2)} ${by.toFixed(2)}`;

  return { path, arrowHead };
}

export function hitTestElement(
  wx: number,
  wy: number,
  el: CanvasElement,
  elementsMap: Record<string, CanvasElement>,
  toleranceWorld: number
): boolean {
  if (el.type === 'shape' || el.type === 'text') {
    return (
      wx >= el.x - toleranceWorld &&
      wx <= el.x + el.width + toleranceWorld &&
      wy >= el.y - toleranceWorld &&
      wy <= el.y + el.height + toleranceWorld
    );
  }

  if (el.type === 'ink') {
    for (let i = 0; i < el.points.length; i++) {
      const p = el.points[i];
      if (Math.hypot(wx - p.x, wy - p.y) <= toleranceWorld + 5) {
        return true;
      }
      if (i > 0) {
        const prev = el.points[i - 1];
        const proj = projectPointToSegment(wx, wy, prev.x, prev.y, p.x, p.y);
        if (proj.dist <= toleranceWorld + 5) return true;
      }
    }
    return false;
  }

  if (el.type === 'connector') {
    const { x1, y1, x2, y2 } = resolveConnectorEndpoints(el, elementsMap);
    const proj = projectPointToSegment(wx, wy, x1, y1, x2, y2);
    return proj.dist <= toleranceWorld + 6;
  }

  return false;
}
