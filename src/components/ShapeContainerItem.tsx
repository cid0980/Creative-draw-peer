import { createEffect, createSignal, Show } from 'solid-js';
import { Check, GripHorizontal, PenLine, Trash2 } from 'lucide-solid';
import { resolveInkColor, resolveStrokeWidth } from '../utils/geometry';
import { StampSvg } from './StampSvg';
import type { ShapeElement, ToolType } from '../types';

interface ShapeContainerItemProps {
  element: () => ShapeElement | undefined;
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
  const [focusedLocally, setFocusedLocally] = createSignal(false);

  const el = () => props.element();

  createEffect(() => {
    const current = el();
    if (!current || !inputRef) return;
    if (!focusedLocally() && inputRef.value !== current.label) {
      inputRef.value = current.label;
    }
  });

  const strokeColor = () => {
    const current = el();
    return current ? resolveInkColor(current.colorKey, props.isDark()) : 'inherit';
  };

  const strokeWidth = () => {
    const current = el();
    return current ? resolveStrokeWidth(current.weight) : 2.25;
  };

  const fillBg = () =>
    props.isDark() ? 'rgba(28, 28, 33, 0.88)' : 'rgba(255, 255, 255, 0.88)';
  const invScale = () => Math.min(1.5, Math.max(0.75, 1 / props.zoom()));

  const handlePointerDown = (e: PointerEvent) => {
    const current = el();
    if (!current) return;
    const tool = props.activeTool();
    if (tool !== 'select') return;
    e.stopPropagation();

    if (!props.isSelected()) {
      props.onSelect(current.id, false);
      props.onStartDrag(current.id, e);
    } else if (!props.isEditing()) {
      props.onStartDrag(current.id, e);
    }
  };

  const handleDblClick = (e: MouseEvent) => {
    const current = el();
    if (!current) return;
    e.stopPropagation();
    props.onSelect(current.id, true);
    requestAnimationFrame(() => inputRef?.focus());
  };

  // Position label lower for circuit symbols so text sits cleanly below the wire
  const isBottomLabelVariant = () => {
    const v = el()?.variant ?? '';
    return (
      v.startsWith('phys-resistor') ||
      v.startsWith('phys-capacitor') ||
      v.startsWith('phys-battery') ||
      v.startsWith('phys-inductor') ||
      v.startsWith('phys-switch') ||
      v.startsWith('phys-spring') ||
      v === 'chem-reversible'
    );
  };

  return (
    <Show when={el()}>
      {(item) => (
        <div
          style={{
            position: 'absolute',
            transform: `translate3d(${item().x}px, ${item().y}px, 0)`,
            width: `${item().width}px`,
            height: `${item().height}px`,
            'pointer-events': props.activeTool() === 'select' ? 'auto' : 'none',
          }}
          onPointerDown={handlePointerDown}
          onDblClick={handleDblClick}
        >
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

          <Show when={props.isSelected()}>
            <div
              class="studio-island flex items-center justify-between gap-1 rounded-lg px-1.5"
              style={{
                position: 'absolute',
                top: '-40px',
                left: '0px',
                height: '30px',
                'min-width': '116px',
                transform: `scale(${invScale()})`,
                'transform-origin': 'bottom left',
                cursor: 'grab',
                'z-index': 20,
                'touch-action': 'none',
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                props.onStartDrag(item().id, e);
              }}
            >
              <div
                class="flex items-center gap-1 px-1"
                style={{ color: 'var(--text-muted)' }}
                title="Drag shape"
              >
                <GripHorizontal size={15} strokeWidth={1.75} />
              </div>
              <div class="studio-divider" style={{ height: '14px' }} />
              <Show
                when={props.isEditing()}
                fallback={
                  <button
                    type="button"
                    class="studio-btn h-6 gap-1 px-1.5 text-[11px] font-semibold"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onSelect(item().id, true);
                      requestAnimationFrame(() => inputRef?.focus());
                    }}
                    title="Edit shape label"
                    aria-label="Edit shape label"
                  >
                    <PenLine size={12} strokeWidth={1.75} />
                    <span>Edit</span>
                  </button>
                }
              >
                <button
                  type="button"
                  class="studio-btn h-6 gap-1 px-1.5 text-[11px] font-semibold"
                  style={{
                    'background-color': 'var(--accent-local)',
                    color: '#FFFFFF',
                  }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    inputRef?.blur();
                    props.onSelect(item().id, false);
                  }}
                  title="Finish editing shape label"
                  aria-label="Done editing"
                >
                  <Check size={12} strokeWidth={2.25} />
                  <span>Done</span>
                </button>
              </Show>
              <div class="studio-divider" style={{ height: '14px' }} />
              <button
                type="button"
                class="studio-btn h-6 w-6"
                style={{ color: '#E11D48' }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  props.onDelete(item().id);
                }}
                title="Delete shape"
                aria-label="Delete shape"
              >
                <Trash2 size={13} strokeWidth={1.75} />
              </button>
            </div>
          </Show>

          <StampSvg
            variant={item().variant}
            width={item().width}
            height={item().height}
            stroke={strokeColor()}
            strokeWidth={strokeWidth()}
            fill={fillBg()}
          />

          <div
            class={`flex h-full w-full ${
              isBottomLabelVariant() ? 'items-end pb-1' : 'items-center'
            } justify-center p-2 text-center`}
            style={{ position: 'relative', 'z-index': 1 }}
          >
            <Show
              when={props.isEditing()}
              fallback={
                <div
                  class="w-full whitespace-pre-line break-words select-none"
                  style={{
                    'font-size': '14px',
                    'line-height': '1.35',
                    'font-weight': item().weight === 'bold' ? 600 : 500,
                    color: strokeColor(),
                    'pointer-events': 'none',
                  }}
                >
                  {item().label}
                </div>
              }
            >
              <textarea
                ref={(node) => {
                  inputRef = node;
                  node.value = item().label;
                }}
                class="canvas-textarea text-center"
                placeholder="Label..."
                style={{
                  color: strokeColor(),
                  'font-size': '14px',
                  'line-height': '1.35',
                  height: isBottomLabelVariant() ? '28px' : 'auto',
                  'max-height': '100%',
                }}
                onInput={(e) => props.onChangeLabel(item().id, e.currentTarget.value)}
                onFocus={() => {
                  setFocusedLocally(true);
                  props.onFocusMobileProtect(item());
                }}
                onBlur={() => {
                  setFocusedLocally(false);
                }}
                onPointerDown={(e) => e.stopPropagation()}
              />
            </Show>
          </div>

          <Show when={props.isSelected()}>
            <div
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                props.onStartResize(item().id, e);
              }}
              title="Drag corner to resize shape"
              style={{
                position: 'absolute',
                right: '-16px',
                bottom: '-16px',
                width: '32px',
                height: '32px',
                display: 'flex',
                'align-items': 'center',
                'justify-content': 'center',
                cursor: 'nwse-resize',
                transform: `scale(${invScale()})`,
                'z-index': 25,
                'touch-action': 'none',
              }}
            >
              <span
                style={{
                  width: '14px',
                  height: '14px',
                  'border-radius': '4px',
                  'background-color': 'var(--bg-canvas)',
                  border: '2.5px solid var(--accent-local)',
                  'box-shadow': '0 1px 4px rgba(0,0,0,0.2)',
                  display: 'block',
                }}
              />
            </div>
          </Show>
        </div>
      )}
    </Show>
  );
}
