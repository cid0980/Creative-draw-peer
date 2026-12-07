import { createEffect, createSignal, Show } from 'solid-js';
import { Check, GripHorizontal, PenLine, Trash2 } from 'lucide-solid';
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
  createEffect(() => {
    const current = el();
    if (!current || !textareaRef) return;
    if (!focusedLocally() && textareaRef.value !== current.text) {
      textareaRef.value = current.text;
    }
  });

  // When entering edit mode explicitly, focus the newly mounted textarea cleanly
  createEffect(() => {
    if (props.isEditing()) {
      requestAnimationFrame(() => {
        if (textareaRef && document.activeElement !== textareaRef) {
          textareaRef.focus();
        }
      });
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

    // If user is actively typing inside the textarea, let native cursor placement work
    if (props.isEditing()) {
      e.stopPropagation();
      return;
    }

    e.stopPropagation();

    // Tapping with explicit Text tool enters edit mode
    if (tool === 'text') {
      props.onSelect(current.id, true);
      return;
    }

    // Select tool: NEVER auto-open keyboard on drag! Always select & start moving immediately.
    if (!props.isSelected()) {
      props.onSelect(current.id, false);
    }
    props.onStartDrag(current.id, e);
  };

  const handleDoubleClick = (e: MouseEvent) => {
    const current = el();
    if (!current) return;
    e.stopPropagation();
    props.onSelect(current.id, true);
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
            cursor: props.isEditing() ? 'text' : 'move',
          }}
          onPointerDown={handleContainerPointerDown}
          onDblClick={handleDoubleClick}
        >
          {/* Top Action Bar: Drag Grip + Edit / Done Keyboard Toggle + Math Solve + Delete */}
          <Show when={props.isSelected()}>
            <div
              class="studio-island flex items-center justify-between gap-1 rounded-lg px-1.5"
              style={{
                position: 'absolute',
                top: '-38px',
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
                title="Drag to move text box"
              >
                <GripHorizontal size={15} strokeWidth={1.75} />
              </div>

              <div class="studio-divider" style={{ height: '14px' }} />

              {/* Explicit Edit / Done Toggle so mobile users can open OR close keyboard anytime */}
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
                    }}
                    title="Edit text (opens keyboard)"
                    aria-label="Edit text"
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
                    textareaRef?.blur();
                    props.onSelect(item().id, false);
                  }}
                  title="Finish editing to move or resize"
                  aria-label="Done editing"
                >
                  <Check size={12} strokeWidth={2.25} />
                  <span>Done</span>
                </button>
              </Show>

              <Show when={liveEquationHint()}>
                {(ans) => (
                  <>
                    <div class="studio-divider" style={{ height: '14px' }} />
                    <button
                      type="button"
                      class="studio-btn studio-mono h-6 px-2 text-[11px] font-semibold"
                      style={{ color: 'var(--accent-local)' }}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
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
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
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

          {/* Render non-focusable static div when NOT editing so Android/iOS NEVER pops open the keyboard during drag/resize! */}
          <Show
            when={props.isEditing()}
            fallback={
              <div
                class="canvas-textarea select-none whitespace-pre-wrap break-words"
                style={{
                  color: item().text ? textColor() : 'var(--text-muted)',
                  'font-weight': fontWeight(),
                  'pointer-events': 'none',
                  opacity: item().text ? 1 : 0.55,
                }}
              >
                {item().text || (props.isSelected() ? 'Tap Edit to type...' : '')}
              </div>
            }
          >
            <textarea
              ref={(node) => {
                textareaRef = node;
                node.value = item().text;
              }}
              class="canvas-textarea"
              placeholder="Type note or 12*4= ..."
              style={{
                color: textColor(),
                'font-weight': fontWeight(),
                cursor: 'text',
              }}
              onInput={handleTextareaInput}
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

          {/* Large 32px Touch Target around Corner Resize Handle so fingers never miss and hit the text! */}
          <Show when={props.isSelected()}>
            <div
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                props.onStartResize(item().id, e);
              }}
              title="Drag corner to resize text box"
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
