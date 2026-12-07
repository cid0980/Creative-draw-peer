import { Show } from 'solid-js';
import { GripHorizontal, Trash2 } from 'lucide-solid';
import { resolveInkColor } from '../utils/geometry';
import type { TextElement, ToolType } from '../types';

interface TextContainerItemProps {
  element: TextElement;
  isSelected: () => boolean;
  isEditing: () => boolean;
  activeTool: () => ToolType;
  isDark: () => boolean;
  zoom: () => number;
  onSelect: (id: string, enterEdit?: boolean) => void;
  onChangeText: (id: string, text: string, autoHeight?: number) => void;
  onStartDrag: (id: string, e: PointerEvent) => void;
  onStartResize: (id: string, e: PointerEvent) => void;
  onDelete: (id: string) => void;
  onFocusMobileProtect: (el: TextElement) => void;
}

export function TextContainerItem(props: TextContainerItemProps) {
  let textareaRef: HTMLTextAreaElement | undefined;

  const textColor = () => resolveInkColor(props.element.colorKey, props.isDark());
  const fontWeight = () => (props.element.weight === 'bold' ? 600 : 500);

  const handleContainerPointerDown = (e: PointerEvent) => {
    const tool = props.activeTool();
    // Let connector or eraser pass through to canvas root handler!
    if (tool === 'connector' || tool === 'eraser' || tool === 'pen' || tool === 'shape') {
      return;
    }

    e.stopPropagation();

    if (!props.isSelected()) {
      props.onSelect(props.element.id, tool === 'text');
      if (tool === 'select') {
        props.onStartDrag(props.element.id, e);
      }
      if (tool === 'text') {
        requestAnimationFrame(() => textareaRef?.focus());
      }
    } else if (!props.isEditing() && tool === 'select') {
      props.onStartDrag(props.element.id, e);
    }
  };

  const handleDoubleClick = (e: MouseEvent) => {
    e.stopPropagation();
    props.onSelect(props.element.id, true);
    requestAnimationFrame(() => textareaRef?.focus());
  };

  const handleTextareaInput = (e: InputEvent & { currentTarget: HTMLTextAreaElement }) => {
    const el = e.currentTarget;
    const val = el.value;
    // Grow height smoothly if text overflows current height
    const neededHeight = Math.max(44, el.scrollHeight + 4);
    const nextHeight = Math.max(props.element.height, neededHeight);
    props.onChangeText(props.element.id, val, nextHeight);
  };

  const handleTextareaFocus = () => {
    props.onSelect(props.element.id, true);
    props.onFocusMobileProtect(props.element);
  };

  // Inverse scale UI chrome controls slightly when zoomed far out so touch handles remain usable
  const invScale = () => Math.min(1.5, Math.max(0.75, 1 / props.zoom()));

  return (
    <div
      style={{
        position: 'absolute',
        transform: `translate3d(${props.element.x}px, ${props.element.y}px, 0)`,
        width: `${props.element.width}px`,
        height: `${props.element.height}px`,
        border: props.isSelected()
          ? '1.5px dashed var(--accent-local)'
          : '1.5px solid transparent',
        'border-radius': '6px',
        'pointer-events':
          props.activeTool() === 'select' || props.activeTool() === 'text'
            ? 'auto'
            : 'none',
      }}
      onPointerDown={handleContainerPointerDown}
      onDblClick={handleDoubleClick}
    >
      {/* Top 28px GripHorizontal Drag Handle + Trash2 Delete Button when selected */}
      <Show when={props.isSelected()}>
        <div
          class="studio-island flex items-center justify-between rounded-md px-1.5"
          style={{
            position: 'absolute',
            top: '-34px',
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
            title="Drag text container"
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
            title="Delete text box"
            aria-label="Delete text box"
          >
            <Trash2 size={13} strokeWidth={1.75} />
          </button>
        </div>
      </Show>

      {/* Borderless transparent textarea on paper background */}
      <textarea
        ref={textareaRef}
        class="canvas-textarea"
        value={props.element.text}
        placeholder={props.isSelected() ? 'Write note...' : ''}
        readOnly={!props.isEditing() && props.activeTool() !== 'text'}
        style={{
          color: textColor(),
          'font-weight': fontWeight(),
          cursor:
            props.isEditing() || props.activeTool() === 'text' ? 'text' : 'move',
        }}
        onInput={handleTextareaInput}
        onFocus={handleTextareaFocus}
        onPointerDown={(e) => {
          if (props.isEditing() || props.activeTool() === 'text') {
            e.stopPropagation();
          }
        }}
      />

      {/* Corner Resize Handle when selected */}
      <Show when={props.isSelected()}>
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            props.onStartResize(props.element.id, e);
          }}
          title="Resize text container"
          style={{
            position: 'absolute',
            right: '-6px',
            bottom: '-6px',
            width: '12px',
            height: '12px',
            'border-radius': '3px',
            'background-color': 'var(--bg-canvas)',
            border: '2px solid var(--accent-local)',
            cursor: 'nwse-resize',
            transform: `scale(${invScale()})`,
          }}
        />
      </Show>
    </div>
  );
}
