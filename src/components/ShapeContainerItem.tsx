import { Show } from 'solid-js';
import { GripHorizontal, Trash2 } from 'lucide-solid';
import { resolveInkColor, resolveStrokeWidth } from '../utils/geometry';
import type { ShapeElement, ToolType } from '../types';

interface ShapeContainerItemProps {
  element: ShapeElement;
  isSelected: () => boolean;
  isEditing: () => boolean;
  activeTool: () => ToolType;
  isDark: () => boolean;
  zoom: () => number;
  onSelect: (id: string, enterEdit?: boolean) => void;
  onChangeLabel: (id: string, label: string) => void;
  onStartDrag: (id: string, e: PointerEvent) => void;
  onStartResize: (id: string, e: PointerEvent) => void;
  onDelete: (id: string) => void;
  onFocusMobileProtect: (el: ShapeElement) => void;
}

export function ShapeContainerItem(props: ShapeContainerItemProps) {
  let inputRef: HTMLTextAreaElement | undefined;

  const strokeColor = () => resolveInkColor(props.element.colorKey, props.isDark());
  const strokeWidth = () => resolveStrokeWidth(props.element.weight);
  const fillBg = () => (props.isDark() ? 'rgba(28, 28, 33, 0.85)' : 'rgba(255, 255, 255, 0.85)');
  const invScale = () => Math.min(1.5, Math.max(0.75, 1 / props.zoom()));

  const handlePointerDown = (e: PointerEvent) => {
    const tool = props.activeTool();
    if (tool !== 'select') return;
    e.stopPropagation();

    if (!props.isSelected()) {
      props.onSelect(props.element.id, false);
      props.onStartDrag(props.element.id, e);
    } else if (!props.isEditing()) {
      props.onStartDrag(props.element.id, e);
    }
  };

  const handleDblClick = (e: MouseEvent) => {
    e.stopPropagation();
    props.onSelect(props.element.id, true);
    requestAnimationFrame(() => inputRef?.focus());
  };

  return (
    <div
      style={{
        position: 'absolute',
        transform: `translate3d(${props.element.x}px, ${props.element.y}px, 0)`,
        width: `${props.element.width}px`,
        height: `${props.element.height}px`,
        'pointer-events': props.activeTool() === 'select' ? 'auto' : 'none',
      }}
      onPointerDown={handlePointerDown}
      onDblClick={handleDblClick}
    >
      {/* Selection dashed outline */}
      <Show when={props.isSelected()}>
        <div
          style={{
            position: 'absolute',
            inset: '-5px',
            border: '1.5px dashed var(--accent-local)',
            'border-radius': '8px',
            'pointer-events': 'none',
          }}
        />
      </Show>

      {/* Top 28px GripHorizontal Drag Handle + Trash2 Delete Button when selected */}
      <Show when={props.isSelected()}>
        <div
          class="studio-island flex items-center justify-between rounded-md px-1.5"
          style={{
            position: 'absolute',
            top: '-38px',
            left: '0px',
            height: '28px',
            'min-width': '84px',
            transform: `scale(${invScale()})`,
            'transform-origin': 'bottom left',
            cursor: 'grab',
            'z-index': 10,
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            props.onStartDrag(props.element.id, e);
          }}
        >
          <div
            class="flex items-center gap-1 px-1"
            style={{ color: 'var(--text-muted)' }}
            title="Drag flowchart shape"
          >
            <GripHorizontal size={15} strokeWidth={1.75} />
          </div>
          <div class="studio-divider" style={{ height: '14px' }} />
          <button
            type="button"
            class="studio-btn h-6 w-6"
            style={{ color: '#E11D48' }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              props.onDelete(props.element.id);
            }}
            title="Delete shape"
            aria-label="Delete shape"
          >
            <Trash2 size={13} strokeWidth={1.75} />
          </button>
        </div>
      </Show>

      {/* Crisp SVG Vector Shape */}
      <svg
        width={props.element.width}
        height={props.element.height}
        viewBox={`0 0 ${props.element.width} ${props.element.height}`}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          overflow: 'visible',
          'pointer-events': 'none',
        }}
      >
        <Show when={props.element.variant === 'rectangle'}>
          <rect
            x={strokeWidth() / 2}
            y={strokeWidth() / 2}
            width={Math.max(4, props.element.width - strokeWidth())}
            height={Math.max(4, props.element.height - strokeWidth())}
            rx="10"
            fill={fillBg()}
            stroke={strokeColor()}
            stroke-width={strokeWidth()}
          />
        </Show>
        <Show when={props.element.variant === 'pill'}>
          <rect
            x={strokeWidth() / 2}
            y={strokeWidth() / 2}
            width={Math.max(4, props.element.width - strokeWidth())}
            height={Math.max(4, props.element.height - strokeWidth())}
            rx={Math.min(props.element.width, props.element.height) / 2}
            fill={fillBg()}
            stroke={strokeColor()}
            stroke-width={strokeWidth()}
          />
        </Show>
        <Show when={props.element.variant === 'diamond'}>
          <polygon
            points={`${props.element.width / 2},${strokeWidth()} ${props.element.width - strokeWidth()},${props.element.height / 2} ${props.element.width / 2},${props.element.height - strokeWidth()} ${strokeWidth()},${props.element.height / 2}`}
            fill={fillBg()}
            stroke={strokeColor()}
            stroke-width={strokeWidth()}
            stroke-linejoin="round"
          />
        </Show>
      </svg>

      {/* Centered Flowchart Node Label */}
      <div
        class="flex h-full w-full items-center justify-center p-2.5 text-center"
        style={{ position: 'relative', 'z-index': 1 }}
      >
        <Show
          when={props.isEditing()}
          fallback={
            <div
              class="w-full break-words select-none"
              style={{
                'font-size': '15px',
                'line-height': '1.4',
                'font-weight': props.element.weight === 'bold' ? 600 : 500,
                color: strokeColor(),
                'pointer-events': 'none',
              }}
            >
              {props.element.label}
            </div>
          }
        >
          <textarea
            ref={inputRef}
            class="canvas-textarea text-center"
            value={props.element.label}
            placeholder="Step label..."
            style={{
              color: strokeColor(),
              'font-size': '15px',
              'line-height': '1.4',
              height: 'auto',
              'max-height': '100%',
            }}
            onInput={(e) => props.onChangeLabel(props.element.id, e.currentTarget.value)}
            onFocus={() => props.onFocusMobileProtect(props.element)}
            onPointerDown={(e) => e.stopPropagation()}
          />
        </Show>
      </div>

      {/* Corner Resize Handle */}
      <Show when={props.isSelected()}>
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            props.onStartResize(props.element.id, e);
          }}
          title="Resize shape"
          style={{
            position: 'absolute',
            right: '-9px',
            bottom: '-9px',
            width: '12px',
            height: '12px',
            'border-radius': '3px',
            'background-color': 'var(--bg-canvas)',
            border: '2px solid var(--accent-local)',
            cursor: 'nwse-resize',
            transform: `scale(${invScale()})`,
            'z-index': 10,
          }}
        />
      </Show>
    </div>
  );
}
