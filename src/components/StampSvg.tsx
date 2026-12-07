import type { ShapeVariant } from '../types';

interface StampSvgProps {
  variant: ShapeVariant;
  width: number;
  height: number;
  stroke: string;
  strokeWidth: number;
  fill: string;
}

export function StampSvg(props: StampSvgProps) {
  const w = () => Math.max(8, props.width);
  const h = () => Math.max(8, props.height);
  const sw = () => props.strokeWidth;
  const pad = () => props.strokeWidth;

  return (
    <svg
      width={w()}
      height={h()}
      viewBox={`0 0 ${w()} ${h()}`}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        overflow: 'visible',
        'pointer-events': 'none',
      }}
    >
      {(() => {
        const W = w();
        const H = h();
        const S = sw();
        const P = pad();
        const c = props.stroke;
        const bg = props.fill;

        switch (props.variant) {
          case 'rectangle':
            return (
              <rect
                x={P}
                y={P}
                width={W - P * 2}
                height={H - P * 2}
                rx="10"
                fill={bg}
                stroke={c}
                stroke-width={S}
              />
            );

          case 'pill':
            return (
              <rect
                x={P}
                y={P}
                width={W - P * 2}
                height={H - P * 2}
                rx={Math.min(W, H) / 2}
                fill={bg}
                stroke={c}
                stroke-width={S}
              />
            );

          case 'circle': {
            const r = Math.max(2, Math.min(W, H) / 2 - P);
            return (
              <circle
                cx={W / 2}
                cy={H / 2}
                r={r}
                fill={bg}
                stroke={c}
                stroke-width={S}
              />
            );
          }

          case 'ellipse':
            return (
              <ellipse
                cx={W / 2}
                cy={H / 2}
                rx={Math.max(2, W / 2 - P)}
                ry={Math.max(2, H / 2 - P)}
                fill={bg}
                stroke={c}
                stroke-width={S}
              />
            );

          case 'triangle':
            return (
              <polygon
                points={`${W / 2},${P} ${W - P},${H - P} ${P},${H - P}`}
                fill={bg}
                stroke={c}
                stroke-width={S}
                stroke-linejoin="round"
              />
            );

          case 'right-triangle': {
            const sq = Math.min(16, W * 0.16, H * 0.16);
            return (
              <g>
                <polygon
                  points={`${P},${P} ${W - P},${H - P} ${P},${H - P}`}
                  fill={bg}
                  stroke={c}
                  stroke-width={S}
                  stroke-linejoin="round"
                />
                <polyline
                  points={`${P},${H - P - sq} ${P + sq},${H - P - sq} ${P + sq},${H - P}`}
                  fill="none"
                  stroke={c}
                  stroke-width={Math.max(1.5, S * 0.75)}
                />
              </g>
            );
          }

          case 'diamond':
            return (
              <polygon
                points={`${W / 2},${P} ${W - P},${H / 2} ${W / 2},${H - P} ${P},${H / 2}`}
                fill={bg}
                stroke={c}
                stroke-width={S}
                stroke-linejoin="round"
              />
            );

          case 'parallelogram': {
            const skew = Math.min(28, W * 0.18);
            return (
              <polygon
                points={`${P + skew},${P} ${W - P},${P} ${W - P - skew},${H - P} ${P},${H - P}`}
                fill={bg}
                stroke={c}
                stroke-width={S}
                stroke-linejoin="round"
              />
            );
          }

          case 'hexagon': {
            const inset = W * 0.24;
            return (
              <polygon
                points={`${inset},${P} ${W - inset},${P} ${W - P},${H / 2} ${W - inset},${H - P} ${inset},${H - P} ${P},${H / 2}`}
                fill={bg}
                stroke={c}
                stroke-width={S}
                stroke-linejoin="round"
              />
            );
          }

          case 'cylinder': {
            const ry = Math.min(20, H * 0.14);
            return (
              <g>
                <path
                  d={`M ${P},${P + ry} L ${P},${H - P - ry} A ${W / 2 - P} ${ry} 0 0 0 ${W - P},${H - P - ry} L ${W - P},${P + ry} Z`}
                  fill={bg}
                  stroke={c}
                  stroke-width={S}
                  stroke-linejoin="round"
                />
                <ellipse
                  cx={W / 2}
                  cy={P + ry}
                  rx={Math.max(2, W / 2 - P)}
                  ry={ry}
                  fill={bg}
                  stroke={c}
                  stroke-width={S}
                />
              </g>
            );
          }

          case 'cloud':
            return (
              <path
                d={`M ${W * 0.26},${H * 0.78} H ${W * 0.76} A ${W * 0.18} ${H * 0.22} 0 0 0 ${W * 0.80},${H * 0.38} A ${W * 0.22} ${H * 0.28} 0 0 0 ${W * 0.42},${H * 0.26} A ${W * 0.18} ${H * 0.22} 0 0 0 ${W * 0.18},${H * 0.44} A ${W * 0.16} ${H * 0.20} 0 0 0 ${W * 0.26},${H * 0.78} Z`}
                fill={bg}
                stroke={c}
                stroke-width={S}
                stroke-linejoin="round"
              />
            );

          case 'callout': {
            const bodyH = H * 0.76;
            return (
              <path
                d={`M ${P + 8},${P} H ${W - P - 8} Q ${W - P},${P} ${W - P},${P + 8} V ${bodyH - 8} Q ${W - P},${bodyH} ${W - P - 8},${bodyH} H ${W * 0.42} L ${W * 0.24},${H - P} L ${W * 0.28},${bodyH} H ${P + 8} Q ${P},${bodyH} ${P},${bodyH - 8} V ${P + 8} Q ${P},${P} ${P + 8},${P} Z`}
                fill={bg}
                stroke={c}
                stroke-width={S}
                stroke-linejoin="round"
              />
            );
          }

          // --- MATHEMATICS ---
          case 'math-axes': {
            const cx = W / 2;
            const cy = H / 2;
            const stepX = (W - 24) / 8;
            const stepY = (H - 24) / 8;
            const ticks: any[] = [];
            for (let i = -3; i <= 3; i++) {
              if (i === 0) continue;
              ticks.push(
                <line
                  x1={cx + i * stepX}
                  y1={cy - 4}
                  x2={cx + i * stepX}
                  y2={cy + 4}
                  stroke={c}
                  stroke-width={Math.max(1.2, S * 0.7)}
                />,
                <line
                  x1={cx - 4}
                  y1={cy + i * stepY}
                  x2={cx + 4}
                  y2={cy + i * stepY}
                  stroke={c}
                  stroke-width={Math.max(1.2, S * 0.7)}
                />
              );
            }
            return (
              <g>
                <line x1={8} y1={cy} x2={W - 8} y2={cy} stroke={c} stroke-width={S} />
                <polyline
                  points={`${W - 15},${cy - 5} ${W - 8},${cy} ${W - 15},${cy + 5}`}
                  fill="none"
                  stroke={c}
                  stroke-width={S}
                />
                <line x1={cx} y1={H - 8} x2={cx} y2={8} stroke={c} stroke-width={S} />
                <polyline
                  points={`${cx - 5},15 ${cx},8 ${cx + 5},15`}
                  fill="none"
                  stroke={c}
                  stroke-width={S}
                />
                {ticks}
                <text x={W - 14} y={cy - 10} fill={c} font-size="12" font-weight="600">
                  x
                </text>
                <text x={cx + 10} y={16} fill={c} font-size="12" font-weight="600">
                  y
                </text>
              </g>
            );
          }

          case 'math-numberline': {
            const cy = H * 0.52;
            const count = 8;
            const span = W - 32;
            const step = span / count;
            return (
              <g>
                <line x1={10} y1={cy} x2={W - 10} y2={cy} stroke={c} stroke-width={S} />
                <polyline
                  points={`17,${cy - 5} 10,${cy} 17,${cy + 5}`}
                  fill="none"
                  stroke={c}
                  stroke-width={S}
                />
                <polyline
                  points={`${W - 17},${cy - 5} ${W - 10},${cy} ${W - 17},${cy + 5}`}
                  fill="none"
                  stroke={c}
                  stroke-width={S}
                />
                {Array.from({ length: count + 1 }).map((_, idx) => {
                  const tx = 16 + idx * step;
                  const num = idx - count / 2;
                  return (
                    <g>
                      <line
                        x1={tx}
                        y1={cy - 6}
                        x2={tx}
                        y2={cy + 6}
                        stroke={c}
                        stroke-width={Math.max(1.4, S * 0.8)}
                      />
                      <text
                        x={tx}
                        y={cy + 20}
                        fill={c}
                        font-size="10"
                        text-anchor="middle"
                      >
                        {num}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          }

          case 'math-angle': {
            const ox = P + 12;
            const oy = H - P - 10;
            const r = Math.min(W, H) * 0.34;
            return (
              <g>
                <line x1={ox} y1={oy} x2={W - P - 8} y2={oy} stroke={c} stroke-width={S} />
                <line
                  x1={ox}
                  y1={oy}
                  x2={W * 0.72}
                  y2={P + 10}
                  stroke={c}
                  stroke-width={S}
                />
                <path
                  d={`M ${ox + r},${oy} A ${r} ${r} 0 0 0 ${ox + r * 0.62},${oy - r * 0.78}`}
                  fill="none"
                  stroke={c}
                  stroke-width={Math.max(1.5, S * 0.8)}
                />
              </g>
            );
          }

          case 'math-cube': {
            const d = Math.min(W, H) * 0.26;
            const x1 = P;
            const y1 = P + d;
            const bw = W - P * 2 - d;
            const bh = H - P * 2 - d;
            return (
              <g fill="none" stroke={c} stroke-width={S} stroke-linejoin="round">
                <rect x={x1} y={y1} width={bw} height={bh} fill={bg} />
                <polygon
                  points={`${x1},${y1} ${x1 + d},${P} ${x1 + bw + d},${P} ${x1 + bw},${y1}`}
                  fill={bg}
                />
                <polygon
                  points={`${x1 + bw},${y1} ${x1 + bw + d},${P} ${x1 + bw + d},${P + bh} ${x1 + bw},${y1 + bh}`}
                  fill={bg}
                />
                <line
                  x1={x1 + d}
                  y1={P}
                  x2={x1 + d}
                  y2={P + bh}
                  stroke-dasharray="4 4"
                  stroke-opacity="0.55"
                />
                <line
                  x1={x1}
                  y1={y1 + bh}
                  x2={x1 + d}
                  y2={P + bh}
                  stroke-dasharray="4 4"
                  stroke-opacity="0.55"
                />
                <line
                  x1={x1 + d}
                  y1={P + bh}
                  x2={x1 + bw + d}
                  y2={P + bh}
                  stroke-dasharray="4 4"
                  stroke-opacity="0.55"
                />
              </g>
            );
          }

          case 'math-cone': {
            const ry = Math.min(20, H * 0.13);
            const cy = H - P - ry;
            return (
              <g fill="none" stroke={c} stroke-width={S} stroke-linejoin="round">
                <path
                  d={`M ${W / 2},${P} L ${P},${cy} A ${W / 2 - P} ${ry} 0 0 0 ${W - P},${cy} Z`}
                  fill={bg}
                />
                <path
                  d={`M ${P},${cy} A ${W / 2 - P} ${ry} 0 0 1 ${W - P},${cy}`}
                  stroke-dasharray="4 4"
                  stroke-opacity="0.55"
                />
                <line
                  x1={W / 2}
                  y1={P}
                  x2={W / 2}
                  y2={cy}
                  stroke-dasharray="3 3"
                  stroke-opacity="0.55"
                />
              </g>
            );
          }

          case 'math-venn': {
            const r = Math.min(H / 2 - P, W * 0.31);
            return (
              <g>
                <circle
                  cx={W * 0.37}
                  cy={H / 2}
                  r={r}
                  fill={bg}
                  fill-opacity="0.45"
                  stroke={c}
                  stroke-width={S}
                />
                <circle
                  cx={W * 0.63}
                  cy={H / 2}
                  r={r}
                  fill={bg}
                  fill-opacity="0.45"
                  stroke={c}
                  stroke-width={S}
                />
              </g>
            );
          }

          case 'math-integral':
            return (
              <g>
                <rect
                  x={P}
                  y={P}
                  width={W - P * 2}
                  height={H - P * 2}
                  rx="8"
                  fill={bg}
                  stroke={c}
                  stroke-width={Math.max(1.2, S * 0.6)}
                  stroke-dasharray="4 3"
                />
                <path
                  d={`M ${P + 28},${P + 14} C ${P + 20},${P + 14} ${P + 20},${H / 2} ${P + 20},${H / 2} C ${P + 20},${H - P - 14} ${P + 20},${H - P - 14} ${P + 12},${H - P - 14}`}
                  fill="none"
                  stroke={c}
                  stroke-width={S + 0.6}
                  stroke-linecap="round"
                />
              </g>
            );

          case 'math-matrix': {
            const bw = 12;
            return (
              <g fill="none" stroke={c} stroke-width={S} stroke-linecap="round">
                <path d={`M ${P + bw},${P} H ${P} V ${H - P} H ${P + bw}`} />
                <path
                  d={`M ${W - P - bw},${P} H ${W - P} V ${H - P} H ${W - P - bw}`}
                />
              </g>
            );
          }

          // --- PHYSICS ---
          case 'phys-resistor': {
            const cy = H * 0.38;
            const x0 = W * 0.18;
            const x1 = W * 0.82;
            const seg = (x1 - x0) / 6;
            const amp = Math.min(14, H * 0.2);
            const pts = [
              `${P},${cy}`,
              `${x0},${cy}`,
              `${x0 + seg * 0.5},${cy - amp}`,
              `${x0 + seg * 1.5},${cy + amp}`,
              `${x0 + seg * 2.5},${cy - amp}`,
              `${x0 + seg * 3.5},${cy + amp}`,
              `${x0 + seg * 4.5},${cy - amp}`,
              `${x0 + seg * 5.5},${cy + amp}`,
              `${x1},${cy}`,
              `${W - P},${cy}`,
            ].join(' ');
            return (
              <polyline
                points={pts}
                fill="none"
                stroke={c}
                stroke-width={S}
                stroke-linejoin="round"
                stroke-linecap="round"
              />
            );
          }

          case 'phys-capacitor': {
            const cy = H * 0.38;
            const gap = 12;
            const plateH = Math.min(34, H * 0.48);
            return (
              <g stroke={c} stroke-width={S} stroke-linecap="round">
                <line x1={P} y1={cy} x2={W / 2 - gap / 2} y2={cy} />
                <line
                  x1={W / 2 - gap / 2}
                  y1={cy - plateH / 2}
                  x2={W / 2 - gap / 2}
                  y2={cy + plateH / 2}
                />
                <line
                  x1={W / 2 + gap / 2}
                  y1={cy - plateH / 2}
                  x2={W / 2 + gap / 2}
                  y2={cy + plateH / 2}
                />
                <line x1={W / 2 + gap / 2} y1={cy} x2={W - P} y2={cy} />
              </g>
            );
          }

          case 'phys-battery': {
            const cy = H * 0.38;
            return (
              <g stroke={c} stroke-width={S} stroke-linecap="round">
                <line x1={P} y1={cy} x2={W / 2 - 8} y2={cy} />
                <line x1={W / 2 - 8} y1={cy - 18} x2={W / 2 - 8} y2={cy + 18} />
                <line
                  x1={W / 2 + 6}
                  y1={cy - 10}
                  x2={W / 2 + 6}
                  y2={cy + 10}
                  stroke-width={S + 1.2}
                />
                <line x1={W / 2 + 6} y1={cy} x2={W - P} y2={cy} />
                <text
                  x={W / 2 - 18}
                  y={cy - 12}
                  fill={c}
                  stroke="none"
                  font-size="12"
                  font-weight="600"
                >
                  +
                </text>
              </g>
            );
          }

          case 'phys-inductor': {
            const cy = H * 0.42;
            const x0 = W * 0.18;
            const span = W * 0.64;
            const r = span / 8;
            return (
              <path
                d={`M ${P},${cy} H ${x0} A ${r} ${r} 0 0 1 ${x0 + r * 2},${cy} A ${r} ${r} 0 0 1 ${x0 + r * 4},${cy} A ${r} ${r} 0 0 1 ${x0 + r * 6},${cy} A ${r} ${r} 0 0 1 ${x0 + r * 8},${cy} H ${W - P}`}
                fill="none"
                stroke={c}
                stroke-width={S}
                stroke-linecap="round"
              />
            );
          }

          case 'phys-switch': {
            const cy = H * 0.46;
            const x0 = W * 0.32;
            const x1 = W * 0.68;
            return (
              <g stroke={c} stroke-width={S} stroke-linecap="round">
                <line x1={P} y1={cy} x2={x0} y2={cy} />
                <circle cx={x0} cy={cy} r="3.5" fill={bg} />
                <line x1={x0 + 3} y1={cy - 2} x2={x1 - 2} y2={cy - 18} />
                <circle cx={x1} cy={cy} r="3.5" fill={bg} />
                <line x1={x1} y1={cy} x2={W - P} y2={cy} />
              </g>
            );
          }

          case 'phys-bulb': {
            const cy = H / 2;
            const r = Math.min(W, H) * 0.28;
            return (
              <g stroke={c} stroke-width={S} fill="none">
                <line x1={P} y1={cy} x2={W / 2 - r} y2={cy} />
                <circle cx={W / 2} cy={cy} r={r} fill={bg} />
                <line
                  x1={W / 2 - r * 0.65}
                  y1={cy - r * 0.65}
                  x2={W / 2 + r * 0.65}
                  y2={cy + r * 0.65}
                />
                <line
                  x1={W / 2 + r * 0.65}
                  y1={cy - r * 0.65}
                  x2={W / 2 - r * 0.65}
                  y2={cy + r * 0.65}
                />
                <line x1={W / 2 + r} y1={cy} x2={W - P} y2={cy} />
              </g>
            );
          }

          case 'phys-ground': {
            const cx = W / 2;
            const y0 = H * 0.48;
            return (
              <g stroke={c} stroke-width={S} stroke-linecap="round">
                <line x1={cx} y1={P + 6} x2={cx} y2={y0} />
                <line x1={cx - 22} y1={y0} x2={cx + 22} y2={y0} />
                <line x1={cx - 14} y1={y0 + 8} x2={cx + 14} y2={y0 + 8} />
                <line x1={cx - 6} y1={y0 + 16} x2={cx + 6} y2={y0 + 16} />
              </g>
            );
          }

          case 'phys-pulley': {
            const cx = W / 2;
            const r = Math.min(24, W * 0.22);
            const py = P + 28;
            return (
              <g stroke={c} stroke-width={S} fill="none">
                <line x1={cx - 28} y1={P + 4} x2={cx + 28} y2={P + 4} />
                <line x1={cx} y1={P + 4} x2={cx} y2={py} />
                <circle cx={cx} cy={py} r={r} fill={bg} />
                <circle cx={cx} cy={py} r="3" fill={c} />
                <line x1={cx - r} y1={py} x2={cx - r} y2={H * 0.66} />
                <line x1={cx + r} y1={py} x2={cx + r} y2={H * 0.56} />
                <rect
                  x={cx - r - 14}
                  y={H * 0.66}
                  width="28"
                  height="26"
                  rx="3"
                  fill={bg}
                />
                <rect
                  x={cx + r - 14}
                  y={H * 0.56}
                  width="28"
                  height="26"
                  rx="3"
                  fill={bg}
                />
              </g>
            );
          }

          case 'phys-incline': {
            return (
              <g stroke={c} stroke-width={S} fill="none" stroke-linejoin="round">
                <polygon
                  points={`${P},${H - P} ${W - P},${H - P} ${W - P},${P + 16}`}
                  fill={bg}
                />
                <g
                  transform={`translate(${W * 0.48}, ${H * 0.48}) rotate(${
                    (-Math.atan2(H - P * 2 - 16, W - P * 2) * 180) / Math.PI
                  })`}
                >
                  <rect x="-18" y="-26" width="36" height="26" rx="3" fill={bg} />
                </g>
              </g>
            );
          }

          case 'phys-spring': {
            const cy = H * 0.44;
            const coils = 7;
            const x0 = P + 14;
            const x1 = W - P - 14;
            const step = (x1 - x0) / coils;
            let d = `M ${P},${cy} H ${x0}`;
            for (let i = 0; i < coils; i++) {
              const sx = x0 + i * step;
              d += ` Q ${sx + step * 0.25},${cy - 16} ${sx + step * 0.5},${cy} Q ${sx + step * 0.75},${cy + 16} ${sx + step},${cy}`;
            }
            d += ` H ${W - P}`;
            return (
              <path
                d={d}
                fill="none"
                stroke={c}
                stroke-width={S}
                stroke-linecap="round"
              />
            );
          }

          case 'phys-lens-convex': {
            const cx = W / 2;
            const curve = W * 0.36;
            return (
              <g stroke={c} stroke-width={S} fill="none">
                <line
                  x1={0}
                  y1={H / 2}
                  x2={W}
                  y2={H / 2}
                  stroke-dasharray="4 4"
                  stroke-opacity="0.5"
                />
                <path
                  d={`M ${cx},${P} Q ${cx + curve},${H / 2} ${cx},${H - P} Q ${cx - curve},${H / 2} ${cx},${P} Z`}
                  fill={bg}
                />
              </g>
            );
          }

          case 'phys-lens-concave': {
            const left = W * 0.24;
            const right = W * 0.76;
            const indent = W * 0.16;
            return (
              <g stroke={c} stroke-width={S} fill="none">
                <line
                  x1={0}
                  y1={H / 2}
                  x2={W}
                  y2={H / 2}
                  stroke-dasharray="4 4"
                  stroke-opacity="0.5"
                />
                <path
                  d={`M ${left},${P} H ${right} Q ${right - indent},${H / 2} ${right},${H - P} H ${left} Q ${left + indent},${H / 2} ${left},${P} Z`}
                  fill={bg}
                />
              </g>
            );
          }

          case 'phys-wave': {
            const cy = H / 2;
            const amp = H * 0.38;
            const q = (W - P * 2) / 4;
            return (
              <g stroke={c} stroke-width={S} fill="none">
                <line
                  x1={P}
                  y1={cy}
                  x2={W - P}
                  y2={cy}
                  stroke-dasharray="3 3"
                  stroke-opacity="0.45"
                />
                <path
                  d={`M ${P},${cy} Q ${P + q * 0.5},${cy - amp} ${P + q},${cy} T ${P + q * 2},${cy} T ${P + q * 3},${cy} T ${P + q * 4},${cy}`}
                  stroke-linecap="round"
                />
              </g>
            );
          }

          // --- CHEMISTRY ---
          case 'chem-benzene':
          case 'chem-cyclohexane': {
            const cx = W / 2;
            const cy = H / 2;
            const r = Math.min(W, H) * 0.44;
            const pts: string[] = [];
            for (let i = 0; i < 6; i++) {
              const ang = (Math.PI / 3) * i - Math.PI / 2;
              pts.push(`${cx + r * Math.cos(ang)},${cy + r * Math.sin(ang)}`);
            }
            return (
              <g stroke={c} stroke-width={S} fill="none" stroke-linejoin="round">
                <polygon points={pts.join(' ')} fill={bg} />
                {props.variant === 'chem-benzene' && (
                  <circle cx={cx} cy={cy} r={r * 0.58} />
                )}
              </g>
            );
          }

          case 'chem-beaker': {
            return (
              <g stroke={c} stroke-width={S} fill="none" stroke-linejoin="round">
                <path
                  d={`M ${P + 6},${P + 8} L ${P + 12},${P + 16} V ${H - P - 10} Q ${P + 12},${H - P} ${P + 22},${H - P} H ${W - P - 22} Q ${W - P - 12},${H - P} ${W - P - 12},${H - P - 10} V ${P + 8} Z`}
                  fill={bg}
                />
                <line
                  x1={P + 14}
                  y1={H * 0.56}
                  x2={W - P - 14}
                  y2={H * 0.56}
                  stroke-dasharray="5 3"
                  stroke-opacity="0.6"
                />
              </g>
            );
          }

          case 'chem-flask': {
            const nw = W * 0.16;
            const cx = W / 2;
            return (
              <g stroke={c} stroke-width={S} fill="none" stroke-linejoin="round">
                <path
                  d={`M ${cx - nw},${P + 6} H ${cx + nw} V ${H * 0.36} L ${W - P - 8},${H - P - 10} Q ${W - P - 4},${H - P} ${W - P - 16},${H - P} H ${P + 16} Q ${P + 4},${H - P} ${P + 8},${H - P - 10} L ${cx - nw},${H * 0.36} Z`}
                  fill={bg}
                />
                <line x1={cx - nw - 4} y1={P + 6} x2={cx + nw + 4} y2={P + 6} />
              </g>
            );
          }

          case 'chem-testtube': {
            const r = (W - P * 2 - 16) / 2;
            const cx = W / 2;
            return (
              <g stroke={c} stroke-width={S} fill="none">
                <path
                  d={`M ${cx - r},${P + 8} V ${H - P - r} A ${r} ${r} 0 0 0 ${cx + r},${H - P - r} V ${P + 8}`}
                  fill={bg}
                />
                <line
                  x1={cx - r - 5}
                  y1={P + 8}
                  x2={cx + r + 5}
                  y2={P + 8}
                  stroke-linecap="round"
                />
              </g>
            );
          }

          case 'chem-reversible': {
            const cy = H * 0.54;
            return (
              <g stroke={c} stroke-width={S} fill="none" stroke-linecap="round">
                <line x1={P + 8} y1={cy - 5} x2={W - P - 8} y2={cy - 5} />
                <line
                  x1={W - P - 8}
                  y1={cy - 5}
                  x2={W - P - 18}
                  y2={cy - 12}
                />
                <line x1={P + 8} y1={cy + 5} x2={W - P - 8} y2={cy + 5} />
                <line x1={P + 8} y1={cy + 5} x2={P + 18} y2={cy + 12} />
              </g>
            );
          }

          case 'chem-bohr': {
            const cx = W / 2;
            const cy = H / 2;
            const rOuter = Math.min(W, H) * 0.44;
            const rInner = rOuter * 0.62;
            return (
              <g stroke={c} stroke-width={Math.max(1.4, S * 0.8)} fill="none">
                <circle cx={cx} cy={cy} r={rOuter} stroke-dasharray="4 3" />
                <circle cx={cx} cy={cy} r={rInner} />
                <circle cx={cx} cy={cy - rInner} r="3.5" fill={c} />
                <circle cx={cx} cy={cy + rInner} r="3.5" fill={c} />
                <circle cx={cx + rOuter} cy={cy} r="3.5" fill={c} />
                <circle cx={cx - rOuter} cy={cy} r="3.5" fill={c} />
              </g>
            );
          }

          case 'chem-element':
            return (
              <rect
                x={P}
                y={P}
                width={W - P * 2}
                height={H - P * 2}
                rx="6"
                fill={bg}
                stroke={c}
                stroke-width={S}
              />
            );

          default:
            return (
              <rect
                x={P}
                y={P}
                width={W - P * 2}
                height={H - P * 2}
                rx="8"
                fill={bg}
                stroke={c}
                stroke-width={S}
              />
            );
        }
      })()}
    </svg>
  );
}
