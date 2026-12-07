import { createEffect, createSignal, Show } from 'solid-js';
import { GripHorizontal, Trash2 } from 'lucide-solid';
import { resolveInkColor } from '../utils/geometry';
import { evaluateMathExpression } from '../utils/recognizer';
import type { TextElement, ToolType } from '../types';

interface TextContainerItemProps {
  element: () => TextElement | undefined;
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
  const [focusedLocally, setFocusedLocally] = createSignal(false);

  const el = () => props.element();

  // Sync external Yjs text updates into textarea ONLY when not actively focused locally
  // This prevents cursor jumps and prevents the Android soft keyboard from ever closing while typing!
  createEffect(() => {
    const current = el();
    if (!current || !textareaRef) return;
    if (!focusedLocally() && textareaRef.value !== current.text) {
      textareaRef.value = current.text;
    }
  });

  const textColor = () => {
    const current = el();
    return current ? resolveInkColor(current.colorKey, props.isDark()) : 'inherit';
  };

  const fontWeight = () => (el()?.weight === 'bold' ? 600 : 500);

  const invScale = () => Math.min(1.5, Math.max(0.75, 1 / props.zoom()));

  // Live typed equation solver hint! If user types "12 * 8 =" or "sqrt(144) =", show instant one-tap solve button
  const liveEquationHint = () => {
    const current = el();
    if (!current) return null;
    const trimmed = current.text.trim();
    if (!trimmed.endsWith('=')) return null;
    return evaluateMathExpression(trimmed);
  };

  const handleContainerPointerDown = (e: PointerEvent) => {
    const current = el();
    if (!current) return;
    const tool = props.activeTool();
    if (tool === 'connector' || tool === 'eraser' || tool === 'pen' || tool === 'shape') {
      return;
    }

    e.stopPropagation();

    if (!props.isSelected()) {
      props.onSelect(current.id, tool === 'text');
      if (tool === 'select') {
        props.onStartDrag(current.id, e);
      }
      if (tool === 'text') {
        requestAnimationFrame(() => textareaRef?.focus());
      }
    } else if (!props.isEditing() && tool === 'select') {
      props.onStartDrag(current.id, e);
    }
  };

  const handleDoubleClick = (e: MouseEvent) => {
    const current = el();
    if (!current) return;
    e.stopPropagation();
    props.onSelect(current.id, true);
    requestAnimationFrame(() => textareaRef?.focus());
  };

  const handleTextareaInput = (e: InputEvent & { currentTarget: HTMLTextAreaElement }) => {
    const current = el();
    if (!current) return;
    const target = e.currentTarget;
    const val = target.value;
    const neededHeight = Math.max(44, target.scrollHeight + 4);
    const nextHeight = Math.max(current.height, neededHeight);
    props.onChangeText(current.id, val, nextHeight);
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
          {/* Top 28px GripHorizontal Drag Handle + Live Math Solve Pill + Delete */}
          <Show when={props.isSelected()}>
            <div
              class="studio-island flex items-center justify-between gap-1 rounded-md px-1.5"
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
                props.onStartDrag(item().id, e);
              }}
            >
              <div
                class="flex items-center gap-1 px-1"
                style={{ color: 'var(--text-muted)' }}
                title="Drag text container"
              >
                <GripHorizontal size={15} strokeWidth={1.75} />
              </div>

              <Show when={liveEquationHint()}>
                {(ans) => (
                  <>
                    <div class="studio-divider" style={{ height: '14px' }} />
                    <button
                      type="button"
                      class="studio-btn studio-mono h-6 px-2 text-[11px] font-semibold"
                      style={{ color: 'var(--accent-local)' }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        const nextText = `${item().text.trim()} ${ans()}`;
                        if (textareaRef) textareaRef.value = nextText;
                        props.onChangeText(
                          item().id,
                          nextText,
                          Math.max(item().height, 48)
                        );
                      }}
                      title="Insert calculated result"
                    >
                      = {ans()}
                    </button>
                  </>
                )}
              </Show>

              <div class="studio-divider" style={{ height: '14px' }} />
              <button
                type="button"
                class="studio-btn h-6 w-6"
                style={{ color: '#E11D48' }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  props.onDelete(item().id);
                }}
                title="Delete text box"
                aria-label="Delete text box"
              >
                <Trash2 size={13} strokeWidth={1.75} />
              </button>
            </div>
          </Show>

          <textarea
            ref={(node) => {
              textareaRef = node;
              node.value = item().text;
            }}
            class="canvas-textarea"
            placeholder={props.isSelected() ? 'Type note or 12*4= ...' : ''}
            readOnly={!props.isEditing() && props.activeTool() !== 'text'}
            style={{
              color: textColor(),
              'font-weight': fontWeight(),
              cursor:
                props.isEditing() || props.activeTool() === 'text' ? 'text' : 'move',
            }}
            onInput={handleTextareaInput}
            onFocus={() => {
              setFocusedLocally(true);
              props.onSelect(item().id, true);
              props.onFocusMobileProtect(item());
            }}
            onBlur={() => {
              setFocusedLocally(false);
            }}
            onPointerDown={(e) => {
              if (props.isEditing() || props.activeTool() === 'text') {
                e.stopPropagation();
              } else {
                // Single tap on already-selected text box on mobile enters edit mode cleanly
                if (props.isSelected()) {
                  e.stopPropagation();
                  props.onSelect(item().id, true);
                  requestAnimationFrame(() => textareaRef?.focus());
                }
              }
            }}
          />

          <Show when={props.isSelected()}>
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                props.onStartResize(item().id, e);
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
      )}
    </Show>
  );
}
